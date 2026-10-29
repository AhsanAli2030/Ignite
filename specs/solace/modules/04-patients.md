# Patients: directory, registration, insurance, merge

> Part of the SOLACE Clinic spec ([README](../README.md)). Written from a look-only exploration of the reference app (28 Oct 2026); *(from code)* = read from its front-end code, *(inferred)* = an action not executed.

> Source legend: *observed* = seen in the running app (guarded browser, all four roles); *(from code)* = read from the
> app's compiled bundle; *(inferred)* = deduced, not seen. Personal data is never reproduced: names, phones, e-mails,
> dates of birth and MRNs are described by format only. "the reference app" = the product being documented.
> Role codes: **SA** Super Admin, **RC** Receptionist, **MA** Medical Assistant (nurse), **HP** Healthcare Provider.

## Overview

The Patients module is the reference app's **master patient index and registration desk**. It lets staff:

- **find** a patient (directory with server search by name / MR # / phone, 10–50 rows per page);
- **register** a new patient through a 5-step wizard (Patient Information → Insurance → Pharmacy → Consent &
  Signature → "How did you hear about us?"), or save a **draft** with only name, phone and contact method and then
  **send the registration form link** to the patient by e-mail or SMS so the patient completes it in the patient portal;
- **edit / view** the full patient record (same wizard in edit or view mode; also opened as a full-screen dialog from
  the Encounters, Order notes and Official letters worklists and from Merge);
- keep **insurance** (primary / secondary / tertiary cards, payer list from the billing system, AI extraction from a
  card photo, automatic **eligibility checks** with a clearinghouse, eligibility history and benefit details, a history
  of cancelled / entered-in-error coverage) and **pharmacies**;
- capture **consent** (acknowledgement + uploaded signed consent document) — this is what makes a registration
  "complete", and a complete registration is a **precondition for starting an encounter**;
- **communicate** with the patient: resend the registration form e-mail, send / generate a **patient-portal activation
  link** (e-mail, SMS, or copy to clipboard), with an SMS-eligibility guard and an e-mail fallback;
- change **status**: Active ↔ Inactive, Regular ↔ Test record;
- **link a dependent to a guardian** (a guardian is another patient; the dependent inherits the guardian's contact
  details and consents);
- run per-patient **billing report** (payment history), **EHI export** (single, selected, bulk with reason), add
  **external results**, and **merge** two patient records (moves linked clinical records from a duplicate to the
  survivor).

**Who uses it.** Receptionists (front desk) are the primary users: registration, communications, status changes,
billing report. Medical assistants and providers mostly search, open the record / health record (PHR) and add external
results. The Super Admin sees everything, including test-record conversion, EHI export and merge.

**Connections.** Encounters ("Start encounter" is refused until registration is complete; the patient card / identity
banner, insurance chips, pending payments and the per-encounter insurance snapshot all live there), Scheduling
("Register patient" button on the calendar toolbar; appointments carry an insurance snapshot), Order notes and Official
letters (same patient search + "+ New patient"), PHR / health record (opened from the row menu), Settings → EHI Export
(job list and downloads), billing / claims (payer list, coverage type codes, payment history), the eligibility
clearinghouse, the RPM programme (patient events timeline, external device-registry sync status), and the patient
portal (registration form link, account activation link).

## Screen inventory

| # | Screen | Route / how to open | SA | RC | MA | HP | Kind |
|---|---|---|---|---|---|---|---|
| 1 | Patient directory | `/dashboard/patient/all`; left nav "Patients" | ✓ | ✓ | ✓ | ✓ | page |
| 1a | Row action menu | click any row of the directory | ✓ (all items) | ✓ (8 items) | ✓ (4) | ✓ (4) | context menu |
| 1b | Confirm: resend registration e-mail / send activation link (e-mail, SMS) | row menu | ✓ | ✓ | ✓ (resend only) | ✓ (resend only) | dialog |
| 1c | SMS notification blocked | after an SMS send when the patient cannot receive SMS | ✓ | ✓ | ✓ | ✓ | dialog |
| 1d | Confirm: convert to Test / Normal, Inactive / Active | row menu | ✓ | ✓ (Inactive/Active) | – | – | dialog |
| 1e | Confirm: Export EHI (single / selected) | row menu, toolbar "Export EHI (n)" | ✓ | – | – | – | dialog |
| 1f | Reason for EHI export (bulk > 25) | toolbar "Export EHI (n)" with n > 25 | ✓ | – | – | – | dialog |
| 1g | Payment History Report (billing report) | row menu "Billing Report" | ✓ | ✓ | – | – | dialog (1600 px) |
| 1h | Add External Results | row menu "Add External Results" | ✓ | – | ✓ | ✓ | full-screen overlay |
| 2 | Registration wizard — create | `/dashboard/patient/form/` (only via buttons; a deep link lands on the login page) | ✓ | ✓ | ✓ | ✓ | page (full-height dialog layout) |
| 2' | Registration wizard — edit | `/dashboard/patient/form/:patientId`; row menu "View Patient Form" (new tab); Encounters patient card "Patient Form" | ✓ | ✓ | ✓ | ✓ | page / dialog |
| 2" | Registration wizard — view | `/dashboard/patient/form/:patientId/view`; Merge "Intake Form"; read-only users | ✓ | ✓ | ✓ | ✓ | page / dialog |
| 2.1 | Step 1 Patient Information | wizard step 1 | ✓ | ✓ | ✓ | ✓ | step |
| 2.2 | Step 2 Insurance Information | wizard step 2 | ✓ | ✓ | ✓ | ✓ | step |
| 2.2a | Add insurance (upload card / AI extract / manual) | click an "Add … Insurance" placeholder card | ✓ | ✓ | ✓ | ✓ | modal |
| 2.2b | Insurance card editor (+ eligibility banner) | after "Add details Manually"/AI, or existing coverage | ✓ | ✓ | ✓ | ✓ | card |
| 2.2c | Insurance History | step 2 "History" button (saved patients) | ✓ | ✓ | ✓ | ✓ | dialog |
| 2.2d | Eligibility History | insurance card "Eligibility History" | ✓ | ✓ | ✓ | ✓ | dialog |
| 2.2e | Eligibility Details (result) | insurance card "View details"; Eligibility History row menu | ✓ | ✓ | ✓ | ✓ | dialog |
| 2.3 | Step 3 Pharmacy Information | wizard step 3 | ✓ | ✓ | ✓ | ✓ | step |
| 2.4 | Step 4 Consent & Signature | wizard step 4 | ✓ | ✓ | ✓ | ✓ | step |
| 2.5 | Step 5 How did you hear about us? (referral source) | wizard step 5 | ✓ | ✓ | ✓ | ✓ | step |
| 2.6 | Send Registration Form | after "Save as Draft" of a new patient; header "Send Registration Form" | ✓ | ✓ | ✓ | ✓ | dialog |
| 2.7 | Credentials already registered (duplicate check) | "Submit" of a new patient | ✓ | ✓ | ✓ | ✓ | dialog |
| 2.8 | External RPM registry sync panel | wizard header, edit mode | ✓ | ✓ | ✓ | ✓ | header widget + menu |
| 3 | Existing Patient search | `/dashboard/patient/existing`; "Existing Patient" on the action page | ✓ | ✓ | ✓ | ✓ | page |
| 4 | Patient action landing ("Care You Can Trust") | `/dashboard/patient/action`; "Get Started" on the welcome page | ✓ | ✓ | ✓ | ✓ | page |
| 5 | Patient welcome screen | `/dashboard/patient`, `/dashboard/patient/create` | ✓ | ✓ | ✓ | ✓ | page |
| 6 | Referral source form (bare) | `/dashboard/patient/referral-source/:patientId` | ✓ | ✓ | ✓ | ✓ | page |
| 6a | Patient Referral Source page | `/dashboard/patient/referral-source-page/:patientId` | ✓ | ✓ | ✓ | ✓ | page |
| 7 | Patient Merge | `/dashboard/patient/merge`; More → Clinical → "Merge patients" | ✓ | ✗ (→ /dashboard/visits) | ✗ (→ /dashboard/service-instances) | ✗ (→ /dashboard/service-instances) | page |
| 7a | Merge Patient Links confirmation | "Merge Left into Right" | ✓ | – | – | – | dialog |
| 8 | Patient card (identity banner) | Encounters / Order notes / Official letters toolbar after picking a patient; encounter (visit) form | ✓ | ✓ | ✓ | ✓ | banner |
| 8a | Pending Payments | patient card banner "View" | ✓ | ✓ | ✓ | ✓ | dialog (720 px) |
| 8b | Email Patient Intake Form confirm | patient card | ✓ | ✓ | ✓ | ✓ | dialog |
| 8c | "+ New patient" | Encounters / Order notes / Official letters toolbar; encounter form patient picker | ✓ | ✓ | ✓ | ✓ | full-screen dialog (wizard) |
| 9 | View Insurance Data (encounter snapshot) | encounter form "View Insurance Data" | ✓ | ✓ | ✓ | ✓ | dialog (1400 px) |
| 10 | Update Insurance Information (encounter snapshot) | patient card "Update Insurance" (started past encounter) | ✓ | ✓ | ✓ | ✓ | dialog (90 vw) |
| 11 | Edit Insurance (appointment snapshot) | no entry point found in the current code (legacy) | – | – | – | – | drawer-style dialog |
| 12 | Last seen provider cell / banner | directory column; patient card | ✓ | ✓ | ✓ | ✓ | cell / chip |
| 13 | Registration status icon | directory column; patient card | ✓ | ✓ | ✓ | ✓ | badge |
| 14 | Communication Details | PHR "Patient Interactions" list, communication rows | ✓ | ✓ | ✓ | ✓ | dialog (650 px) |
| 15 | Patient Events timeline (RPM) | RPM dashboard, patient row | ✓* | – | – | – | dialog |
| 16 | Patient-Doctor Dialog (transcript editor) | visit-note (SOAP) tooling | n/v | n/v | n/v | n/v | dialog |
| 17 | Generic export / export-section dialog (export note items to master lists) | visit-note sections (allergies, meds, problems …) | n/v | n/v | n/v | n/v | dialog |
| 18 | File upload control | consent, insurance card, many forms | – | – | – | – | control |

\* RPM pages require `RPM_AI_VIEW_DASHBOARD` (strict, not bypassed by Super Admin); none of the four test roles has it,
so #15 is documented from code only. n/v = not verified per role (the host screens belong to the visit-note group).
#18 is a shared control, not a screen.

---

## 1. Patient directory

- **Route / entry:** `/dashboard/patient/all`. Left sidebar "Patients" (people icon). Child of the `patient` module
  route, which is guarded by `PHR_ACCESS`; `all` additionally requires `VIEW_PATIENTS` *(from code)*. After saving or
  exiting the wizard the app returns here.
- **Roles** *(observed + from code)*:

  | Element | SA | RC | MA | HP | Permission |
  |---|---|---|---|---|---|
  | Page | ✓ | ✓ | ✓ | ✓ | `VIEW_PATIENTS` (+ `PHR_ACCESS` on the module) |
  | "Register patient" button | ✓ | ✓ | ✓ | ✓ | `PATIENTS_CREATE_PATIENT`; disabled in read-only mode |
  | "Export EHI (n)" button | ✓ | – | – | – | `EXPORT_PATIENT_EHI` (no non-admin role has it) |
  | Column "Patient Type" | ✓ | – | – | – | `VIEW_TEST_USER` |
  | Column "Patient Status" (+ inactive patients listed) | ✓ | ✓ | – | – | `UPDATE_PATIENT_STATUS` |
  | Row menu items (active patient) | 11 | 8 | 4 | 4 | see 1a |

- **Purpose:** find a patient and act on them (open record, communications, status, exports).
- **Layout** *(observed)*: left icon sidebar (app shell) · dark navy hero band: title **"Patients"**, subtitle
  **"Search, register, and open patient charts."**, right-aligned context line **"<Clinic name> · <Wed, Oct 28>"** ·
  toolbar inside the hero: full-width search pill, "Export EHI" (ghost, archive icon), "Register patient" (primary,
  person_add icon) · white card with the table (sticky header, horizontal scroll — 14 columns do not fit 1440 px) ·
  table footer: "Showing 1–10 of N patients", "Per page" native select, ‹ › buttons. A floating "Messaging" chat
  launcher overlaps the bottom-right corner of the table footer. "Register patient" is a button nested inside a link
  (nested interactive elements).
- **Data shown** (columns in order; source = `GET /patients` record):

  | Column | Content / format | Sort | Notes |
  |---|---|---|---|
  | ☐ | row checkbox; header checkbox selects the page | – | selection feeds "Export EHI (n)" |
  | FULL NAME ▾ | `user.fullName` | menu: **FIRST NAME** A to Z ↑ / Z to A ↓, **LAST NAME** A to Z ↑ / Z to A ↓, **No sort** — server-side (`sort=user.firstName\|user.lastName&order=asc\|desc`), resets to page 1 | sticky column |
  | MR NO. | `hospitalNo`, format `AAA-0000000` (wraps onto two lines) | click header, **client-side on the current page only** | |
  | CONTACT METHOD | Text / Email / Phone (`preferredContactMethod` TEXT/EMAIL/PHONE) | client-side | |
  | CLINIC | `clinic.name` or "N/A" | – | registering clinic |
  | PHONE | national number without country code (10 digits, unformatted) or "N/A" | client-side | |
  | EMAIL | `user.email` | client-side | |
  | DATE OF BIRTH | `MM/DD/YYYY` (UTC) from `dateOfBirthInt` (YYYYMMDD integer) or "N/A" | – | |
  | GENDER | Male / Female / Unknown / free text entered under "Other" | client-side | |
  | REGISTRATION DATE | `user.createdAt` as `MM/DD/YYYY, h:mm AM` | client-side | |
  | REGISTRATION STATUS | icon only: green `check_circle_outline` = complete, amber `warning` = incomplete; tooltip "Registration Complete" / "Registration Incomplete" | – | rule in 13 |
  | LAST SEEN PROVIDER | provider display name, grey "Inactive" pill if that provider is inactive, date `MM/DD/YYYY` below; "–" if never seen | – | see 12 |
  | PATIENT TYPE | "Test" / "Regular" (`user.isTestUser`) | client-side | SA only |
  | PATIENT STATUS | "Active" / "Inactive" (`user.isActive`) | client-side | SA, RC |

  - **Search:** placeholder "Search patients by name, MR #, or phone"; 300 ms debounce; clear (×) button and Escape
    clear it; sends `searchString`; resets to page 1.
  - **Pagination:** default 10; options 5 / 10 / 25 / 50; ‹ › only (no page numbers, no first/last); footer
    "Showing a–b of N patients".
  - **Filters:** the code declares filters for Contact Method (`in` EMAIL/PHONE/TEXT), Gender (`in`
    MALE/FEMALE/OTHER/UNKNOWN), Patient Type (Test/Regular) and Patient Status (Active/Inactive) and maps them to
    `filters={"preferredContactMethod":{"in":[…]},"user":{"gender":{"in":[…]},"isTestUser":bool,"isActive":bool}}`,
    but the table is configured with `showColumnFilter:false`, so **no filter control is rendered** *(observed: no
    filter icons)*. When the user has `UPDATE_PATIENT_STATUS` every request carries `filters={"user":{"isActive":null}}`
    (= include inactive); other roles get the server default *(inferred: active only)*.
  - **Row click:** selects the row (shift-click = range, ctrl-click = add) **and** opens the row menu at the pointer.
    Clicking a row never opens the chart directly. Right-click does not open the menu *(observed)*.
- **Actions:** toolbar "Register patient" → `/dashboard/patient/form/` (wizard, create). "Export EHI (n)" → 1e/1f.
  Row menu → 1a.
- **States:** loading (table spinner overlay); empty: icon `search_off` + **"No patients found"**; errors are toasts:
  "Request timed out. Please try again." (30 s client timeout), "Network error. Please check your connection.",
  "Failed to load patient data. Please try again." (list then shows empty).
- **API:** `GET /apis/v1/patients?filters=<json>&page=<n>&per_page=<n>[&searchString=<q>][&sort=<field>&order=<asc|desc>]`
  → `{records:[…], meta:{total,count,per_page,page,pages}}` (record keys in **Entities → Patient (list row)**).
  Writes are all behind the row menu (1a).
- **Rules:**
  - Registration complete ⇔ `consent.confirmAccuracy === true` AND (`consent.signatureUrl` OR `consent.documentUrl`
    OR at least one `documents[]` entry) *(from code)*. In the observed sample of 50 rows, 37 had the acknowledgement,
    35 had an intake document, 0 had signatureUrl/documentUrl on the list row.
  - "Quick register" (draft) ⇔ no date of birth *(from code, used by other modules)*.
  - The client maps list rows to a reduced model that **drops `isChild` and `guardianUserId`**, so the "dependent"
    guard on activation-link items never fires in the directory *(from code; consistent with observation — the row found
    by searching a dependent's MR # still offered the activation items)*.
- **UX notes:** row click both selects and pops a menu — no "open chart" affordance, no hover state hinting that rows are
  clickable; the most common task (open the patient) needs two clicks and opens a **new tab** with a success toast
  ("Patient form for user: <name>"); filters exist in code but are invisible; column sorts other than name only reorder
  the visible page (misleading); 14 columns force horizontal scrolling and MR numbers wrap; status is colour + icon only;
  phone numbers unformatted; no saved views, no column chooser, no quick "registration incomplete" filter although that
  is the front desk's main worklist; keyboard shortcuts exist only while the menu is open; the chat launcher covers the
  pager.
- **Kit mapping:** hero → `pageHeader` (banner variant, actions); search → **NEW: recordSearch** (debounced search
  field with clear and Escape); table → `dataTable` (selection, sticky first column, server pagination) +
  `pagination`; status column → `status` (dot/icon with tooltip text, not colour-only); last seen → `facts`-style
  two-line cell (**NEW: personCell**); empty → `emptyState`; filters (missing today) → `filters` chip bar;
  row menu → **NEW: actionMenu** (grouped items, icons, shortcut hints, per-item permission and visibility rules).

### 1a. Row action menu

Opened by clicking a row; floating card with grouped items (icon · label · shortcut key shown on the right; pressing
the key while the menu is open runs the item); dividers between groups. Items are computed per row and per role
*(from code; item lists observed per role)*:

| # | Item (icon, key) | Shown when | Effect |
|---|---|---|---|
| 1 | View Patient Form (description, **V**) | patient active (always in read-only mode) | toast "Patient form for user: <name>", opens `/dashboard/patient/form/:id` in a **new tab** (edit if the user has `PATIENTS_CREATE_PATIENT`, else view) |
| 2 | Billing Report (book, **B**) | active + `PATIENTS_ACTION_BILLING_REPORT` | opens 1g |
| — | divider | | |
| 3 | Resend Registration Email (outgoing_mail, **M**) | active + `PATIENTS_SEND_PATIENTREGISTRATION` | confirm 1b → `POST /patients/patient-registeration-notification/:id/resend` → toast "Registration email resent" |
| 4 | Send Activation Link Email (outgoing_mail, **A**) | active + `PATIENTS_ACTION_SEND_ACTIVATION_LINK` + `PATIENTS_SEND_PATIENTREGISTRATION` + not dependent | confirm 1b → `POST /patients/patient-activation-notification/:id/resend` → "Activation link email sent" |
| 5 | Send Activation Link Text (sms, **G**) | same as 4 | confirm 1b → SMS guard (1c) → `POST /patients/patient-activation-notification/:id/resend-sms` → "Activation link notification sent" |
| 6 | Generate Activation Link (link, **L**) | same as 4 | **no confirmation**; `POST /patients/:id/activation-link` → `{activationLink}` or `{token, expiresAt}` (link built as `<patient-portal>/patient/activate?token=…`) → copied to clipboard → "Activation link copied to clipboard." (fallback "Activation link generated.") |
| — | divider | | |
| 7 | View Health Record (PHR) (visibility, **R**) | active + `PHR_ACCESS` (always in read-only mode) | toast "PHR user: <name>", opens `/dashboard/new-phr/:id` in a new tab |
| 8 | Add External Results (add, **S**) | active + `PATIENTS_ACTION_ADD_EXTERNAL_RESULTS` | opens 1h |
| — | divider (rendered even when it ends the menu — MA/HP see a trailing divider) | | |
| 9 | Convert to Test Patient / Convert to Normal Patient (science / person, **C**) | `VIEW_TEST_USER` + patient active | confirm 1d → `PATCH /patients/:id {user:{isTestUser:true\|false}}` |
| 10 | Convert to Inactive Patient / Convert to Active Patient (person / science, **I**) | `UPDATE_PATIENT_STATUS` + `PATIENTS_CREATE_PATIENT` | confirm 1d → `PATCH /patients/:id {user:{isActive:false\|true}}` |
| — | divider | | |
| 11 | Export EHI (archive) | `EXPORT_PATIENT_EHI` | confirm 1e |

- **Inactive patients:** items 1–8 are hidden; only 9 (hidden too, since it requires active), 10 ("Convert to Active
  Patient") and 11 remain *(from code)*.
- **Read-only users** (`authService.isReadOnly`): only "View Patient Form" and "View Health Record (PHR)".
- **Observed per role (active patient):** SA — 11 items (1–11, convert items shown as "Convert to Test Patient" and "Convert to Inactive Patient"); RC — View Patient Form,
  Billing Report, Resend Registration Email, Send Activation Link Email, Send Activation Link Text, Generate Activation
  Link, View Health Record (PHR), Convert to Inactive Patient; MA and HP — View Patient Form, Resend Registration Email,
  View Health Record (PHR), Add External Results.
- **Error toasts** for activation items *(from code)*: `USER_INACTIVE` → "Patient is inactive. Activation link cannot be
  sent." (generate: "…cannot be generated."); `USER_ALREADY_ACTIVATED` → "Patient account is already activated.";
  `DEPENDENT_ACTIVATION_NOT_ALLOWED` → "Activation links cannot be sent for dependent patients. Use the parent account
  instead." (generate: "…cannot be generated for dependent patients…"); other → server message, or "Activation link could
  not be generated." / "Failed to generate activation link.". Generate also short-circuits client-side when
  `user.isActive === false`.
- A "Resend Registration Text" action exists in code (`POST …/patient-registeration-notification/:id/resend-sms`) but
  no menu item exposes it in the directory.
- Every action also starts a named analytics "flow" (e.g. "Send Activation Link → Send Text") *(from code)*.
- **Kit mapping:** **NEW: actionMenu** (see Reusable elements).

### 1b. Confirm communication dialogs

All are the shared confirmation dialog (400 px; icon; title; message; [Cancel] [confirm]) *(from code)*:

| Action | Title | Message | Confirm |
|---|---|---|---|
| Resend Registration Email | Resend Registration Email | Are you sure you want to resend the registration email to "<name>"? | Resend |
| (Resend Registration SMS, unused) | Resend Registration SMS | …resend the registration SMS to "<name>"? | Resend |
| Send Activation Link Email | Send Activation Link Email | Are you sure you want to send the activation link email to "<name>"? | Send |
| Send Activation Link Text | Send Activation Link SMS | Are you sure you want to send the activation link SMS to "<name>"? | Send |

### 1c. SMS notification blocked

- **Entry:** any SMS send (registration link, activation link, payment link, telehealth link) when the patient's
  registration is complete but the patient cannot receive SMS. SMS is allowed only if `preferredContactMethod = TEXT`
  **and** `smsConsent = true` **and** `smsSubscription ≠ false` (patient has not replied STOP). When the registration is
  incomplete the SMS is sent without this check *(from code)*.
- **Layout:** 420 px, not dismissible by backdrop. Title (warn icon) **"Error: SMS Notification blocked"**; text
  **"Patient has not subscribed to SMS. Would you like to send via Email?"**; [Cancel] [Send via Email].
- **Actions:** Send via Email → the e-mail variant of the same notification; Cancel → nothing sent.
- **Kit mapping:** `dialog` (alert) — part of **NEW: channelPicker** fallback.

### 1d. Confirm status / record-type changes

| Item | Title | Message | Confirm (tone, icon) | Success toast | Error toast |
|---|---|---|---|---|---|
| Convert to Test Patient | Convert to Test Patient | Are you sure you want to convert "<name>" to a test patient? This action will mark the patient as a test record for development/testing purposes. | Convert to Test (warn, science) | Patient "<name>" has been converted to a test patient | Failed to convert patient to test |
| Convert to Normal Patient | Convert to Normal Patient | …convert "<name>" to a normal patient? This action will mark the patient as a regular production record. | Convert to Normal (primary, person) | …converted to a normal patient | Failed to convert patient to normal |
| Convert to Inactive Patient | Convert to Inactive Patient | Are you sure you want to mark "<name>" as an inactive patient? | Deactivate (warn, person_off) | Patient "<name>" has been marked as inactive | Failed to mark patient as inactive |
| Convert to Active Patient | Convert to Active Patient | Are you sure you want to mark "<name>" as an active patient? | Activate (primary, person) | …marked as active | Failed to mark patient as active |

After success the list reloads. **Rule:** saving the patient wizard always sends `user.isActive = true`, i.e. editing
an inactive patient's record silently re-activates it *(from code)*.

### 1e. Export EHI (confirm)

- **Entry:** row menu "Export EHI" (one patient) or toolbar "Export EHI (n)" with 1–25 selected rows.
- **Dialog** *(observed for the single-patient case)*: title "Export EHI" (archive icon) with a close ×; message
  `Create a complete EHI archive for "<name>"?` or `Create one complete EHI archive for N selected patient(s)?`;
  [Cancel] [Start Export].
- **API (from code):** one patient → `POST /ehi-export/patient/:id` (a 409 carrying an existing `ehiExportJobId` counts
  as success); several → `POST /ehi-export/patients {patientIds[]}`. Success toast: **"EHI export queued. Track and
  download it from Settings → EHI Export."**; error "Failed to start EHI export".
- Job statuses (shown in Settings): Pending, Processing, Cancelling (`CANCELLATION_REQUESTED`), Completed, Failed,
  Cancelled, Expired; scopes Single patient / Selected patients / All patients; download
  `GET /ehi-export/jobs/:id/download` (zip), list `GET /ehi-export/jobs?page&per_page`, cancel `DELETE
  /ehi-export/jobs/:id`, "all patients" `POST /ehi-export/all-patients {reason}`, format docs `GET /ehi-export/format`,
  manifest `GET /ehi-export/manifest` *(from code)*.

### 1f. Reason for EHI export (bulk)

- **Entry:** toolbar "Export EHI (n)" with **n > 25** selected.
- **Dialog** (640 px; reuses the generic reason dialog): title **"Reason for EHI export"**; message "Exporting N
  patients is a bulk export. Other administrators will be notified."; textarea **"Reason for export"** (required,
  max 1000, placeholder "Describe why this export is needed — do not include patient names or identifiers", error
  **"A reason is required."**); [Cancel] [Start export].
- **API:** `POST /ehi-export/patients {patientIds, reason}`; same success toast as 1e.
- **Note:** the header checkbox selects only the current page, so reaching > 25 needs page size 50.

### 1g. Payment History Report (Billing Report)

- **Entry:** row menu "Billing Report" (`PATIENTS_ACTION_BILLING_REPORT`; RC, SA). Dialog 1600 px / 90 vw, 90 vh.
- **Layout** *(from code; observed for a patient without payments: tiles "0 TOTAL VISITS", "$0.00 TOTAL PAYMENTS",
  "$0.00 TOTAL REFUNDS", "$0.00 GRAND TOTAL" and the empty right column)*: title (receipt_long) **"Payment History
  Report"** · two columns. **Left:** patient card
  (full name, "ID: <MR #>"); **"Filter by Date Range"** — Start Date and End Date (date pickers), [Generate Report]
  (search icon, disabled while loading); **"Overall Summary"** tiles: Total Visits, Total Payments ($, green), Total
  Refunds ($, red), Grand Total ($, tone by sign); **"Payment Summary by Type"** cards (payment type in Title Case,
  share %, total $, "n payment(s)"). **Right:** **"Payment Records by Visit"**: one card per visit — "Visit i", date,
  visit status, "Invoice: <number>", stats (Total Paid $, Services count, Payments count), "Payment Breakdown" chips
  (type, $ amount, count), "Services" chips (service name), "Payment Records" table (Date `MM/dd/yyyy h:mm a` · Amount
  (± colour) · Type · Status chip **Payment** / **Refund** (by sign) · Notes or "—"); "No payments recorded" when none.
  Footer [Close].
- **States:** "Loading payment history..."; error "Failed to load payment history. Please try again." + [Retry];
  empty right column: receipt icon + "No payment records found for this period".
- **API:** `GET /patients/:id/payment-history[?startDate=YYYYMMDD&endDate=YYYYMMDD]` → array of visits
  `{visitId, visitDateInt, status, invoice{invoiceNumber,totalAmount}, services[{service{name},description}],
  paymentRecords[{paymentDate, amount, paymentType, notes}]}`.
- **Rules:** Total Payments = sum of positive amounts; Total Refunds = |sum of negative amounts|; Grand Total = sum of
  all; type share = type total / grand total; types sorted by absolute total. "Visit i" numbering is the list index,
  not the encounter number.
- **UX notes:** no export/print of the report; date range is optional but "Generate Report" is the only refresh;
  1600 px dialog is wider than most laptop screens.
- **Kit mapping:** `dialog` (full screen on phones) · `field` (date range → `calendar` range) · KPI tiles → `meter`/
  **NEW: statTile** · breakdown chips → `chart` (bar) or `facts` · visit cards → `card` + `dataTable`.

### 1h. Add External Results (overlay)

- **Entry:** row menu "Add External Results" (MA, HP, SA). Opens after the mouse button is released (avoids the click
  falling through), full-screen (100 vw × 100 vh), no backdrop.
- **Content** *(from code)*: hosts the PHR "Orders & Results" list in auto-start mode so that only its **external
  upload modal** is visible (everything else hidden by CSS); closing the upload closes the overlay. The upload modal
  belongs to the PHR results feature (documented by the PHR group). *Observed (MA):* modal **"Upload Result"** (close
  ×) asking "What would you like to upload results for?" with three choice cards — **Labs** "Blood work, panels,
  pathology", **Imaging** "CT, MRI, X-ray, ultrasound", **Procedures** "Endoscopy, screenings, notes".
- **Kit mapping:** `dialog` (full screen) hosting `choice` (cards with icons) + **NEW: documentUpload**.

---

## 2. Patient registration wizard (create / edit / view)

- **Route / entry:**
  - Create: `/dashboard/patient/form/` (empty id) — reached only through buttons: directory "Register patient", the
    scheduling calendar toolbar "Register patient", the action page "New Patient", the existing-patient page "New
    Patient". **Opening the URL directly (reload / deep link) lands on the login page** *(observed)* because the empty
    `:id` segment does not match a route.
  - Create as a full-screen dialog (95 vw × 95 vh, `mode:"create"`): "+ New patient" on the Encounters, Order notes and
    Official letters worklists (tooltip "Add New Patient"); the encounter form's patient picker add button (disabled
    with tooltip "You do not have permission to register patients" without `PATIENTS_CREATE_PATIENT`). After the dialog
    closes the new patient is selected in that worklist *(from code)*.
  - Edit: `/dashboard/patient/form/:patientId` — row menu "View Patient Form" (new tab); appointment list
    "patient details" link (new tab); Encounters patient card "Patient Form" (dialog, `mode:"edit"`).
  - View: `/dashboard/patient/form/:patientId/view`; Merge "Intake Form" (dialog, view); forced view when the user lacks
    `PATIENTS_CREATE_PATIENT` or is in read-only mode.
  - Deep link to a step: `?step=N` opens step N *(from code)*.
- **Roles:** all four roles have `PATIENTS_CREATE_PATIENT`, so all can create and edit *(observed)*. The insurance
  "History" button needs a saved patient + `PATIENTS_CREATE_PATIENT`.
- **Purpose:** capture or review everything needed to treat and bill a patient; finishing step 4 (consent) makes the
  registration "complete".
- **Layout** *(observed)*: full-height card that fills the content area. **Sticky dark header**: left = "Back" (steps
  2–5) or a spacer; centre = 5-step indicator (numbered 70 px circles joined by a line; active step white with ring and
  bold title; invalid steps grey with blurred grey title; steps are clickable — free navigation); right = mode buttons
  (below); top-right corner (edit mode) = external registry sync pill. **Scrollable body** (light grey) with the
  current step, which is a responsive grid of white cards with coloured left borders (5 columns ≥1600 px, 3 ≥1100 px,
  2 ≥768 px, 1 below). A translucent loading shade with spinner covers the card while saving/loading.
- **Header buttons by mode** *(observed + from code)*:

  | Mode | Steps 1–4 | Step 5 |
  |---|---|---|
  | Create (no id) | [Back from step 2] [Save as Draft] [Next ›] | [Back] [Save as Draft] [Submit ›] |
  | Edit, registration incomplete | [Back] [Save as Draft] [Send Registration Form] [Next ›] | [Back] [Save as Draft] [Send Registration Form] [Submit ›] |
  | Edit, registration complete | [Back] [Save and Exit] [Next ›] | [Back] [Save and Exit] [Submit ›] |
  | View | [Back] [Exit] [Next ›] | [Back] [Exit] |

  "Exit" and closing return to `/dashboard/patient/all` (or close the dialog). All buttons disable while saving.
- **Steps:** 1 Patient Information · 2 Insurance Information · 3 Pharmacy Information · 4 Consent & Signature · 5 How
  did you hear about us? Step states: `active`, `invalid` (form invalid), `completed` (valid and before the current
  step). Validation messages appear once a field is touched; after a failed Submit/step jump all fields of the target
  step are marked touched.
- **Actions** *(from code; Save/Submit never pressed)*:
  - **Next / Back / step click** — navigation only, no saving, no validation gate.
  - **Save as Draft** (create, or edit while incomplete) — requires First Name, Last Name, Phone Number, Preferred
    Contact Method, plus Email when the method is Email, plus "Subscriber Relationship with Patient" on every insurance
    card; otherwise toast **"The following fields are required to save as draft: <list>."** Then `POST /patients`
    (create) or `PATCH /patients/:id`. After a **new** draft is created the **Send Registration Form** dialog (2.6)
    opens; afterwards the wizard closes. Errors: 409 → server message (e.g. duplicate); others → HTTP error toast.
  - **Send Registration Form** (edit, incomplete) — opens 2.6 for the saved patient.
  - **Submit** (last step) — validates all steps: step 1 (incl. SMS consents when method = Text and not linked to a
    guardian), every insurance card, every pharmacy card, and step 4 (acknowledgement **and** a consent document). On
    failure it jumps to the first invalid step and toasts **"Please complete all required fields and upload the consent
    form before submitting."**. For a **new** patient not linked to a guardian it then checks credential uniqueness
    (`POST /users/credential-check {credentialsType:"EMAIL"|"PHONENUMBER", credential}` → `{exists}`) and shows 2.7 when
    taken. Then `POST /patients` → toast **"Patient registered successfully"**, or `PATCH /patients/:id` → **"Patient
    registration completed successfully"**; returns to the directory (or closes the dialog with the patient).
  - **Save and Exit** (edit, complete) — runs the same submit path.
  - Server error mapping on save (400): `GUARDIAN_IS_CHILD` "Cannot link to this guardian — they are already a dependent
    patient." · `GUARDIAN_IS_SELF` "A patient cannot be linked as their own guardian." · `PATIENT_HAS_DEPENDENTS` "This
    patient already has dependents and cannot be linked to a guardian." · `GUARDIAN_INACTIVE` "Cannot link to this
    guardian — their account is inactive." · `GUARDIAN_NOT_A_PATIENT` "Cannot link to this guardian — no patient record
    found." · `GUARDIAN_NOT_ACTIVATED` "Guardian is not activated. Please activate the guardian first." ·
    `GUARDIAN_LINK_LOCKED` "Guardian link cannot be changed once set." · else server message or "Unknown error
    occurred, please try again".
- **API (reads, edit/view):** `GET /patients/:id`, then `GET /Insurance-info/patient/:id` (array of coverage), then
  `GET /consent/patient/:id`; lookups `GET /public/lookups/suffixes`, `/public/lookups/states?page&per_page[&searchString]
  [&filters={"ids":[…]}]`, `/public/lookups/cities?stateId&page&per_page`, `/public/lookups/languages`, `/clinic?page&
  per_page&searchString` (edit), `/ezclaim/payers` (payer list), `/partner-ehr/sync-status/patient/:id` (edit header),
  `/trizetto/eligibility-history/latest?patientId&insuranceInfoId` (per saved card).
- **API (writes, from code):** `POST /patients` / `PATCH /patients/:id` with payload:
  `{hospitalNo, isEmail, isSms (create only), guardianUserId (create, or edit when newly linked), clinicId,
  preferredContactMethod, smsConsent, termsAndConditionsConsent, user:{email (trimmed; null clears on edit), firstName,
  lastName, suffix, phoneNumber, dateOfBirthInt, gender, deceasedBoolean, deceasedDate (ISO, only if deceased),
  deceasedNotes, interpreterRequired, emergencyContactName, emergencyContactPhone, emergencyContactRelation, address,
  zip, cityId, stateId, isActive:true}, pharmacyInfo[], insuranceInfo[], consent:{confirmAccuracy, documentUrl},
  referralSource{…} (only if any box ticked), patientEthnicities[{ethnicity}], patientRaces[{race}], otherEthnicity,
  preferredLanguage1/2/3, birthSex, clinicalSex, tribalAffiliation}`. On edit, clinic/city/state/races/ethnicities are
  sent only when changed (dirty).
- **Rules:**
  - Create mode has **no Clinic field**; the clinic comes from the selected clinic context *(inferred)*. Edit shows a
    required Clinic select.
  - Consent checkboxes that are already `true` in the database are **locked** (disabled, checked) in edit.
  - A **dependent** (has a guardian) shows the guardian read-only and its contact fields stay locked; a patient who
    already **has dependents** cannot be linked to a guardian (checkbox hidden).
  - The wizard state is a singleton service: closing the wizard resets all forms; there is **no unsaved-changes
    warning** and no autosave.
  - Legacy, unused form groups exist in code for "Reason for Visit", "Medical History" and "Lifestyle & Social
    History" (tobacco, alcohol, drugs, occupation, social-determinants concerns) from an older 7-step intake; they are
    not rendered.
- **UX notes:** wizard looks linear but never blocks navigation, so errors surface only at Submit; the "Consent
  Disabled" summary on step 4 is the only consolidated error list and uses machine labels ("Zip", "Rel Name",
  "Rel Do B", "Emergency Contact Relation"); invalid step titles are rendered as blurred grey text (unreadable); create
  mode cannot be deep-linked; a draft can be saved without a date of birth, which other modules treat as "quick
  register"; Submit requires an uploaded signed consent file — there is no e-signature capture in staff UI even though
  the step is called "Consent & Signature".
- **Kit mapping:** `steps` (horizontal, clickable, with invalid state) · **NEW: wizardShell** (sticky header with
  steps + mode actions, per-step validation summary, draft/submit) · cards → `card` with `field`s · `dialog` (full
  screen) when opened from worklists.
  ,  (edit, incomplete),
   (deep link to create → login page).

### 2.1 Step 1 — Patient Information

Five cards *(observed)*: **Personal Information** (blue border), **Contact Information** (green), **Address Details**
(amber), **Race & Ethnicity** (purple), **Languages/Communication Preferences** (pink).

| Label | Control | Req. | Validation + exact message | Options / default | Depends on / shown when |
|---|---|---|---|---|---|
| First Name | text (name field) | ✓ | letters and spaces only — other keystrokes are **blocked** (digits, hyphen, apostrophe cannot be typed; observed "Ab3-c" → "Abc"); max 60 (extra keystrokes blocked); "First Name is required."; pattern message "Please enter only letters and spaces." | | |
| Last Name | text (name field) | ✓ | same; "Last Name is required." | | |
| Suffix | free text + autocomplete (dropdown arrow) | – | none | from `/public/lookups/suffixes` (admin-managed; contains II, III, IV, Jr, Sr, Mr. and unvalidated test values) | |
| Date of Birth | segmented date `MM/DD/YYYY` + calendar button | ✓ | "Valid Date of Birth is required!"; "Enter a valid date (MM/DD/YYYY)"; "Date must be on or before <Mon D, YYYY>" (no future dates); "Month must be between 1 and 12"; "Day must be between 1 and <n>"; "Year must be between 1900 and 2100" | 2-digit years expand to the past century rule | max = today |
| Gender | radio + "Specify" text when Other | ✓ | "Please specify your gender" (custom); "Specify is required." | Male, Female, Other (free text stored as the value), Unknown | |
| Birth Sex | radio | – | | Male, Female, Unknown, Asked but unknown, Other | |
| Clinical Sex | radio | – | | Male, Female | |
| Deceased | checkbox panel | – | | unchecked | when checked: **Date** (segmented date, ≤ today) and **Notes** (textarea) appear; unchecking clears and disables them |
| Clinic | searchable select (`/clinic`) | ✓ (edit) | required | clinics; placeholder "Select Clinic*" ("Clinic" in view) | edit / view only |
| Link account to guardian | checkbox | – | | unchecked | create/edit, hidden for existing dependents, for patients with dependents and in view mode |
| Guardian patient | searchable select over patients (name + phone as secondary line), excludes children and the patient itself | (✓ when linking) | "This patient is already a dependent and cannot be selected as a guardian."; toast "Guardian is not activated. Please activate the guardian first." (when this patient's own account is activated and the guardian's is not); empty search "No options found" | placeholder "Search guardian patient" | when "Link account to guardian" is ticked; after choosing, hint **"Contact information linked from guardian: <name>"** and the phone, e-mail, contact method and both consents are copied from the guardian and locked |
| Guardian | read-only text | | | | existing dependents (edit/view) |
| Phone Number | phone: country select (+1 US `(###) ###-####` default, +92, +971, +44, +91) + masked number | ✓ (not when linked) | "Mobile number is required"; "Mobile number is incorrect" (wrong length for the country; observed "(555" → error); the control can also show "Mobile no. already registered!" but this form reports duplicates through 2.7 instead | stored as digits with country code | |
| Email | e-mail text | ✓ only when method = Email | "Email is required."; "Please enter a valid email address." (no "@", spaces). Note: `abc@x` (no TLD) is accepted *(observed)* | | |
| Preferred Contact Method | radio | ✓ | "This field is required" | **Email, Text** (PHONE exists in data and filters but is not offered) | |
| SMS consent box | two checkboxes in a blue box | ✓ both (`requiredTrue`) when method = Text and not linked to a guardian | toast on Next/Submit: "Please accept the Terms of Service & Privacy Policy and the text message consent to continue." | (1) "By checking, I accept the **Terms of Service** and **Privacy Policy**." (links open in a new tab) (2) "I agree to receive text messages from <practice> including appointment reminders, scheduling updates, telehealth visit links, and payment notifications. Message and data rates may apply. Message frequency varies. Reply STOP to opt out, HELP for help." | method = Text. Switching the method resets both boxes (unless locked). If the patient (or linked guardian) unsubscribed from SMS the box is replaced by **"SMS Notification Blocked — Please ask the patient to re-subscribe to messaging by sending START from their phone."** |
| Emergency Contact Name | text (name field, placeholder "Full Name") | ✓ | "Full Name is required."; letters/spaces only | | |
| Emergency Phone Number | phone | ✓ | as Phone Number | | |
| Relationship | radio + "Specify" when Other | ✓ | "Please specify relationship"; "Specify is required." | Spouse, Parent, Other | |
| Address | textarea (2 lines) | ✓ | "Address is required."; max 150 | single free-text line (no line 2, no county) | |
| State | searchable select (`/public/lookups/states`, server search) | ✓ | required | placeholder "Select State*"; list mixes US states with non-US and test entries | |
| City | searchable select (`/public/lookups/cities?stateId=`) | ✓ | required | placeholder "Select City*"; e.g. a large state returns thousands of places incl. CDPs, paged 30 at a time | **disabled until a state is chosen**; cleared when the state changes |
| ZIP Code | text, digits only | ✓ | "ZIP Code is required."; "Please enter a valid 5-digit ZIP code." (exactly 5; letters blocked; ZIP+4 not supported although another message mentions it) | | |
| Race | checkboxes ("Select all that apply") | – | "Asked but unknown" is exclusive: ticking it while others are ticked asks **"Confirm Selection — Selecting "Asked but unknown" will clear all other selected races. Do you want to proceed?"** [Cancel] [Proceed]; while ticked the others are disabled | Asked but unknown (listed first), American Indian or Alaska Native, Asian, Black or African American, Native Hawaiian or Other Pacific Islander, White, Other Race | |
| Ethnicity | checkboxes | – | same exclusive rule ("…clear all other selected ethnicities…") | Asked but unknown, Hispanic or Latino, Not Hispanic or Latino | |
| Tribal Affiliation | select | – | | placeholder "Select tribal affiliation"; 15 federally recognised tribes (e.g. "Cherokee Nation", "Navajo Nation, Arizona, New Mexico, & Utah", "Native Village of Afognak") | |
| Interpreter Required | checkbox | – | | unchecked | |
| Primary Language | searchable select (`/public/lookups/languages`, label with flag) | – | | placeholder "Select Primary Language" | hint "Select up to 3 preferred languages in order of preference" |
| Secondary Language | same | – | | | enabled only when Primary is set; cleared when Primary is cleared |
| Tertiary Language | same | – | | | enabled only when Secondary is set |

- **Not in the UI although in the data model:** pronouns (He/Him, She/Her, They/Them, Other — options defined, never
  rendered), "other ethnicity" free text, `parentPatientId`, `hospitalNo` (MR # is system-generated, format
  `AAA-0000000`, never editable).
- **Observed required messages after blurring an empty form:** "First Name is required.", "Last Name is required.",
  "Valid Date of Birth is required!", "Mobile number is required" (×2), "Full Name is required.", "Address is
  required.", "ZIP Code is required." (radio groups and selects only complain after interaction or Submit).
- **UX notes:** name fields reject legitimate characters (hyphens, apostrophes, accents); phone country list is short
  and unusual for a US clinic; lookup lists are polluted with test data; city list is huge with no type-ahead hint;
  emergency contact name error says "Full Name is required." (ambiguous); no address autocomplete/validation; no
  duplicate warning while typing name + DOB.
- **Kit mapping:** `field` (text, textarea, select), `choice` (radios; **NEW: choiceWithOther** for "Other → Specify"),
  `multiple` (checkbox list; **NEW: exclusiveOption** rule for "Asked but unknown"), **NEW: dateInput** (segmented,
  typed, keyboard stepping), **NEW: phoneInput**, **NEW: addressBlock** (state → city cascade + ZIP),
  `combobox` (suffix, languages, clinic, guardian — **NEW: recordPicker** for the guardian), **NEW: consentBlock**
  (SMS/terms), `toggle`/checkbox panel (Deceased reveal).

### 2.2 Step 2 — Insurance Information

- **Layout** *(observed)*: optional **[History]** (stroked, history icon; saved patients with `PATIENTS_CREATE_PATIENT`)
  top-right; grid of up to 3 cards. Coverage is ordered **Primary → Secondary → Tertiary**; a dashed placeholder card
  ("add_circle_outline **Add Primary Insurance** — Click to add insurance information") is shown for the next missing
  priority only (Secondary appears once Primary exists, Tertiary once Secondary exists). Removing a card shifts the
  ones below up a priority. Loading: "Loading insurance companies..."; view mode with no coverage: placeholder hidden
  and empty state "No Insurance Information — Insurance information will appear here when added.".
- Clicking a placeholder opens **2.2a**; a card is then edited with **2.2b**.
- **Rules:** insurance is optional for registration; each existing card must be valid to Submit (Insurance Company,
  Member ID, Subscriber Relationship, and subscriber name + DOB when the patient is not the subscriber); Save as Draft
  only needs the relationship. Coverage set to Cancelled / Entered in error leaves the active list but is still sent so
  the server moves it to history *(from code)*.

#### 2.2a Add insurance modal

- **Layout** *(observed)*: centred modal; title "Add <Primary|Secondary|Tertiary> Insurance"; subtitle "Upload front &
  back of your insurance card — AI will extract the details automatically." (PDF mode: "Upload a single PDF with front &
  back of your insurance card — AI will extract the details automatically."); close ×; segmented toggle **Front and
  Back Images | Single Images PDF**; drop zones **Front of Insurance Card** and **Back of Insurance Card** (PDF mode: one
  "Upload Images Pdf"), each with "Upload front/back" / "Replace front/back", file size shown, image preview (fetched
  as an authenticated blob) or "PDF uploaded"; buttons **[Add details Manually]** and **[✨ Extract with AI]** (enabled
  when both images, or the PDF, are uploaded; label "Extracting..." with spinning icon while running); error line;
  footer "🔒 Your data is secure and will not be stored without your consent."
- **Files:** category `INSURANCE_CARD`, max 10 MB, images `.jpg,.jpeg,.png,.webp` / PDF `.pdf`; uploaded immediately via
  `POST /documents/upload` (multipart: file, name, category) → `{url, documentId}` *(from code)*.
- **Extract with AI:** `POST /insurance-info/extract-from-card {cardFrontUrl, cardBackUrl?}` → `{companyName, planName,
  memberId, groupNumber, expiryDateInt, copayAmount}`; the company is matched to the payer list by exact name; when no
  expiry is returned the card defaults to **31 Dec of the current year**; coverage type comes from the payer's claim
  filing indicator. Error: server message or "AI extraction failed. You can still enter insurance details manually."
- **Add details Manually:** converts the placeholder into an empty card (card images, if uploaded, are kept on the card).
- **Kit mapping:** `dialog` + **NEW: documentUpload** (two slots, image/PDF modes, preview) + `tabs` (segmented) +
  primary/secondary buttons.

#### 2.2b Insurance card editor

Card title "Primary Insurance" / "Secondary Insurance" / "Tertiary Insurance" (+ grey **"Draft"** badge when Status =
Draft), remove × (tooltip "Remove Insurance"; confirm **"Remove Primary Insurance — Are you sure you want to remove
this primary insurance?"** [Cancel] [Remove]), then the **eligibility banner** and the fields *(observed + from code)*:

| Label | Control | Req. | Validation / message | Options | Notes |
|---|---|---|---|---|---|
| Insurance Company* | autocomplete over the payer list (`GET /ezclaim/payers`, alphabetical, "Empty Payer" pinned first) | ✓ | "Insurance Company is required"; on blur a value that is not exactly a payer name is **cleared**; warning icon with tooltip: "This insurance company is not in the list. Please contact administration for assistance." / "No eligibility or external payer ID configured for <payer>. Eligibility check is unavailable until <billing system> sync provides one." | typing does **not** filter — matching payers (name or state) are moved to the top and highlighted *(observed: 17 options before and after typing)* | choosing a payer stores its UUID and sets Coverage Type Code |
| Coverage Type Code | select | – | | —, CI — Commercial Insurance Co., MC — Medicaid, BL — Blue Cross/Blue Shield, MB — Medicare Part B, MA — Medicare Part A, 1 — Medicare, 111 — Medicare HMO, 112 — Medicare PPO, 113 — Medicare POS, 121 — Medicare Fee For Service, 122 — Medicare Drug Benefit, 2 — Medicaid, 3 — Other Government, 5 — Private Health Insurance, 6 — Blue Cross/Blue Shield, 7 — Managed Care, Unspecified, 81 — Self-pay, 9 — Other | auto-set from the payer |
| Subscriber Relationship with Patient* | select | ✓ | "Relationship is required" | 1 Self - patient is the insured; 2 Spouse - patient is the spouse of the insured; 3 Natural Child - Insured has Financial Responsibility; 4 Natural Child - Insured does not have Financial Responsibility; 5 Step Child; 6 Foster Child; 7 Ward of the Court; 8 Employee; 9 Unknown - patient's relationship to the insured is unknown; 10 Handicapped Dependent; 11 Organ Donor; 12 Cadaver Donor; 13 Grandchild; 14 Niece/Nephew; 15 Injured Plaintiff; 16 Sponsored Dependent; 17 Minor Dependent of a Minor Dependent; 18 Parent; 19 Grandparent; 53 Life Partner; 99 Other | changing it clears eligibility auto-fill and the last check |
| Full Name* (subscriber) | text, placeholder "Enter name" | ✓ when relationship ≠ Self | required | | shown when relationship ≠ Self; cleared when Self |
| Date of Birth* (subscriber) | segmented date, ≤ today | ✓ when ≠ Self | required / date messages | | same |
| Insurance Member ID* | text | ✓ | "Insurance Member ID is required."; soft warning icon (amber) with tooltip **"Member ID needs at least 6 characters (n/6)"** (min length 6 — blocks Submit, shown as "(invalid length)" in the step-4 summary) | | |
| Insurance Plan | text | – | | | |
| Insurance Group No. | text | – | | | |
| Plan class value | text, placeholder "Plan class value (plan id)" | – | | | |
| Status | select | – | choosing **Cancelled** asks "Cancel insurance — Are you sure you want to mark this insurance as cancelled? It will be moved to Insurance History."; **Entered in error** asks "Entered in error — Are you sure you want to mark this insurance as entered in error? It will be moved to Insurance History."; cancel restores the previous status | —, Active, Cancelled, Draft, Entered in error | confirmed → card leaves the list (history) |
| Active Date | segmented date | – | date messages | | auto-fillable |
| Expiry Date | segmented date (future-year mode) | – | date messages | | auto-fillable |
| **Coverage Details** — Copay Amount | number ($) | – | | default 0 | auto-fillable |
| Co-Insurance % | number | – | | | auto-fillable |
| Yearly Deductible | number ($) | – | | default 0 | **Primary only**; auto-fillable |
| Deductible Remaining | number ($) | – | | default 0 | **Primary only**; auto-fillable |
| Deductible Met | number ($), **read-only** | – | | = Yearly Deductible − Deductible Remaining | **Primary only** |
| Coverage & Benefits | textarea (4 lines) | – | | | auto-fillable |

- **Auto-filled fields** get a green "✓ Auto-filled" badge and are **locked** while the eligibility result stands
  (copay, co-insurance, yearly deductible, deductible remaining, active date, expiry date, coverage & benefits).
- **Eligibility banner** (top of the card) — states and texts *(observed + from code)*:

  | State | Icon / tone | Text |
  |---|---|---|
  | idle | info, grey | "Add Insurance Company and Member ID to check eligibility automatically" |
  | warning | warning, amber | "Please add the patient's date of birth to check eligibility in previous step" · "Please select Subscriber Relationship with Patient to check eligibility" · "Please add subscriber Full Name and Date of Birth to check eligibility" |
  | checking | spinner, blue | "Checking eligibility with <clearinghouse>..." |
  | active | check_circle, green | server banner message or "Coverage active"; extra badge **"EB*1 Active"** when the response has benefit info code 1 |
  | inactive | warning, red | server banner message or "Coverage inactive" |
  | error | cancel, red | server message, error message, or "Eligibility check failed" |

  Under it a meta row: "Last checked: MM/dd/yyyy, h:mm a" · **View details** (disabled, tooltip "No eligibility details
  yet", until a result exists) · **Eligibility History** (saved patients). A ↻ **Re-check eligibility** icon button
  appears once a check exists (not in view mode).
- **Automatic eligibility check** *(from code; never triggered during this documentation)*: 3 s after any change to
  company, member ID, payer, patient DOB (step 1), relationship, subscriber name or DOB — if not view mode, a company
  is chosen, the patient has first/last name and DOB, the relationship is chosen (and subscriber name + DOB unless
  Self), member ID ≥ 6 chars, the payer has an eligibility or external payer ID, and the combination differs from the
  last successful check → `POST /trizetto/check-eligibility` with `{patientId?, insuranceInfoId?, insuranceType,
  companyName, ezClaimInsuranceId, payEligibilityPayerID, payExternalID, memberId, groupNumber, patientRelationshipCode,
  relationFullName?, relationDob?, patientFirstName, patientLastName, patientDob, patientGender?}`. Manual re-check uses
  the same call and toasts the blocking reason ("Patient and insurance details are required for eligibility check").
  **Response** (used by the banner and dialogs): `{isActive, coverageStatus: active|inactive|rejected|
  no_active_coverage, bannerMessage, message, successCode, eligibilityLastCheckedTime, autoFill:{copayAmount,
  coInsurancePercent, yearlyDeductible, deductibleRemaining, activeDate, expiryDate, coverageAndBenefits},
  details:{payerName, payerId, subscriber{firstName,lastName,memberId,dob,gender,address,city,state,zip},
  dependent{firstName,lastName}, pcpName, pcpNpi, benefits[{serviceTypeCode, info, benefitAmount, percent,
  coverageLevel, inPlanNetworkIndicator, timePeriodQualifier, messages[], planSponsorName}]}}`. On an active result the
  auto-fill is applied; on inactive/error previously auto-filled values are reset. Saved cards hydrate their last
  result from `GET /trizetto/eligibility-history/latest`.
- **Observed messages on an empty manual card after blur:** "Insurance Company is required", "Relationship is
  required", "Insurance Member ID is required.".
- **UX notes:** the payer field looks like a search but does not filter; leaving it with a near-match silently clears
  it; the member-ID minimum is shown only as an icon tooltip; vendor jargon leaks into the UI ("EB*1 Active", vendor
  name in the banner); deductible maths is implicit; nothing explains why eligibility did not run until the banner
  text is read.
- **Kit mapping:** **NEW: coverageCard** (insurance card editor with priority, status, auto-fill locks and an
  eligibility banner) built from `card`, `field`, `combobox` (payer), `status`, and **NEW: eligibilityBanner**.
- *Observed in view mode for a saved card (company and member ID present, never checked):* the banner still shows the
  **idle** text "Add Insurance Company and Member ID to check eligibility automatically" — misleading.
   (view mode).

#### 2.2c Insurance History dialog

- **Entry:** step 2 [History] (saved patient). 900 px.
- **List view:** title "Insurance History", close ×; table **Priority** (Primary/Secondary/Tertiary) · **Company** ·
  **Status** (pill: Cancelled / Entered in error, distinct colours) · **Changed** (`MM/dd/yyyy, h:mm a`) · [View];
  paginator 5/10/25 (default 10) with first/last buttons. States: "Loading insurance history..." (spinning icon),
  "Could not load insurance history." + [Retry], empty **"No cancelled or entered-in-error insurance."**.
- **Detail view:** row click or [View] → title "<Priority> insurance (<Status>)", back arrow, note "Read-only. Status
  changed <MM/dd/yyyy, h:mm a>." (or "on an unknown date"), the coverage rendered as a disabled insurance card.
- **API:** `GET /insurance-info/patient/:id/history?page&per_page` → `{records[{insuranceInfoId, insuranceType,
  companyName, coverageStatus, statusChangedAt, …coverage fields}], meta{total}}`.
- **Kit mapping:** `dialog` + `dataTable` + `pagination` + `status`; detail = coverageCard (read-only).

#### 2.2d Eligibility History dialog

- **Entry:** insurance card "Eligibility History". 95 vw (max 1280 px) × 85 vh.
- **Layout:** title "Eligibility History", subtitle = the card's company name, close ×; table with column filter:
  **Checked At** (browser locale date-time) · **Status** (eligibility badge: label + tone) · **Company** · **Insurance
  Type** (filterable Primary / Secondary / Tertiary, pre-filtered to the card's priority) · **Patient Name** ·
  **Checked By**; page sizes 5/10/20; empty "No eligibility checks recorded yet"; row menu **"View Details"** (only
  when the stored response exists) → 2.2e.
- **API:** `GET /trizetto/eligibility-history?patientId&page&per_page[&insuranceType=PRIMARY,SECONDARY][&insuranceInfoId]`
  → `{records[{checkedAt, coverageStatus, coverageStatusLabel, companyName, insuranceType, patientName,
  checkedByUserName, responseJson}], meta{total}}`.
- *Observed:* active filter chip "Insurance Type: Primary ×" with "Clear All" above the table; empty state with
  `search_off` icon; footer "Showing 0 of 0 records", "Per page" 5/10/20, ‹ ›.
- **Kit mapping:** `dialog` + `dataTable` (+ `filters`) + `status`.

#### 2.2e Eligibility Details dialog

- **Entry:** card "View details"; history row "View Details". 920 px.
- **Sections** (each only when it has data): **Payer Information** — Payer, Payer ID, Coverage (badge Active/Inactive +
  "Coverage active and verified" / "Coverage inactive" / banner message + plan text); **Insured's Information** —
  header "<name> · <address>", Member ID, Date of Birth (`MM/DD/YYYY`), Gender (M/F → Male/Female), Group / Plan;
  **Dependent on File** — Name; **Primary Care Provider on File** — Provider, NPI; **Benefit Details** table — Service
  Type · Benefit · Amount · Coverage · Network · Notes. Empty: response message or "No eligibility details available." +
  "Success code: <code>". Footer **[Print]** (prints the sections through a hidden frame, titled "Eligibility Details")
  **[OK]**.
- **Code → label maps** *(from code)*: Benefit: A Co-Insurance, B Co-Payment, C Deductible, G/1 Active Coverage,
  F Limitations, I Non-Covered, CB Coverage Basis. Coverage level: IND Individual, FAM Family, EMP Employee Only,
  ESP Employee and Spouse, ECH Employee and Children. Network: Y In-Network, N Out-of-Network. Service type: 1 Medical
  Care, 30 Health Benefit Plan Coverage (default), 33 Chiropractic, 35 Dental Care, 47 Hospital – Inpatient,
  48 Hospital – Outpatient, 50 Hospital – Emergency, 86 Emergency Services, 98 Professional Visit – PCP,
  A0 Professional Visit – Specialist, MH Mental Health, UC Urgent Care (multi-codes joined by ", "). Time period:
  23 Calendar Year, 24 Year to Date, 25 Contract, 26 Episode, 27 Visit, 28 Outlier, 29/30 Remaining, 31 Not Applicable,
  6 Hour, 7 Day, 21/22 Service Year. Amount: "$x" or "x%" or "—".
- **Eligibility status badge** (shared): Active → green; Inactive → amber ("warning" tone) or red ("error" tone, used in
  this dialog); Rejected / No active coverage → red; anything else grey.
- **Kit mapping:** `dialog` + `facts` (sections) + `dataTable` (benefits) + `status` + print action →
  **NEW: eligibilityReport**.

### 2.3 Step 3 — Pharmacy Information

- **Layout** *(observed)*: horizontally scrolling row of "Pharmacy N" cards (blue border) followed by a dashed **"Add
  Pharmacy — Click to add pharmacy information"** card (hidden in view mode); view mode with none: "No pharmacy
  information added".
- **Fields** (per card):

  | Label | Control | Req. | Validation / message |
  |---|---|---|---|
  | Pharmacy Name* | text, placeholder "e.g., CVS Pharmacy" | ✓ | max 200; message reads **"e.g., CVS Pharmacy is required."** (placeholder used as the field name) |
  | State* | searchable select (states) | ✓ | |
  | City* | searchable select, disabled until a state is chosen | ✓ | |
  | ZIP Code* | digits only | ✓ | exactly 5; "ZIP Code is required." / "Please enter a valid 5-digit ZIP code." |
  | Full Address (Optional) | text | – | max 300 |
  | Pharmacy Phone (Optional) | phone input | – | max 20 |
  | Pharmacy Fax (Optional) | phone input | – | max 20 |

- **Actions:** remove × (tooltip "Remove Pharmacy") → "Remove Pharmacy — Are you sure you want to remove this
  pharmacy?" [Cancel] [Remove]; remaining cards renumber.
- **Payload:** `pharmacyInfo[{pharmacyInfoId, pharmacyName, pharmacyAddress, cityId, stateId, zip, pharmacyPhoneNumber,
  pharmacyFaxNumber}]`. No "preferred" flag, no pharmacy directory search (manual entry only).
- **Kit mapping:** **NEW: repeatableCardList** (add / remove / renumber) + `field`s + addressBlock.

### 2.4 Step 4 — Consent & Signature

- **Layout** *(observed)*: one card "Acknowledgment".
  - When steps 1–3 are invalid, a yellow banner (warning icon) **"Consent Disabled — Please complete the following
    required fields before signing the consent form:"** with up to 3 groups, each a link to its step:
    "Patient Information (First Name, Last Name, Gender, Phone Number, Preferred Contact Method, Address, City, Zip,
    Emergency Contact Name, Emergency Contact Phone, Emergency Contact Relation)", "Insurance Information (Insurance
    Company, Insurance Member ID (invalid length), Rel Name, Rel Do B)", "Pharmacy Information (Pharmacy Name, State,
    Zip)"; fallback "Please review the previous steps (Patient Information, Insurance, Pharmacy) for incomplete or
    invalid details." The whole consent form is disabled meanwhile. Labels are generated from field keys (suffix
    "(invalid date)", "(invalid format)", "(invalid length)", "(invalid)").
  - Checkbox **"I confirm that the information provided is accurate and complete."**
  - Messages: "You must acknowledge the terms to proceed." · "A consent document is present — please check the
    acknowledgment." · "You checked the acknowledgment — please upload a consent document or uncheck the box."
  - **No document yet:** upload zone "Document File" (category `CONSENT`, max 10 MB, drag-and-drop, accepted
    `.pdf,.jpg,.jpeg,.png,.webp`, help "Optional. If you upload a consent document, please also check the acknowledgment
    box.") → green box "Document uploaded successfully!" + [View Document].
  - **Existing document (edit/view):** "Existing Intake Form Document" — file name, [View] (opens in a new tab via an
    authenticated URL), [Download], [Replace] (edit only), "Document uploaded on MM/DD/YYYY, h:mm a". Replace opens an
    orange panel "Replace Consent Form Document" with [Cancel] and an upload zone "New Document File" ("Upload a new
    consent form document to replace the existing one.").
- **Rules:** acknowledgement and document must agree (both or neither) — otherwise the group is invalid
  (`consentMismatch`); Submit additionally requires both. Payload `consent:{confirmAccuracy, documentUrl}`; the server
  returns `consent{confirmAccuracy, signatureUrl, documentUrl, signatureDate}` and `documents[{documentCategory:
  INTAKE_FORM, documentName, pdfUrl, createdAt}]` (the patient-portal intake produces the INTAKE_FORM document)
  *(from code / observed shape)*.
- **UX notes:** the acknowledgement is ticked by staff on the patient's behalf; no signature pad, no consent versioning,
  no per-consent types (treatment, privacy notice, financial responsibility) — just one file.
- **Kit mapping:** **NEW: consentBlock** (acknowledgement + document + state messages) + **NEW: documentUpload**;
  missing-fields banner → **NEW: validationSummary** (grouped, linked to steps).

### 2.5 Step 5 — How did you hear about us? (referral source)

- **Layout** *(observed)*: four cards of checkboxes (multi-select):
  - **Word of Mouth / Referral** — Friend or Family Member; Another Doctor or Clinic; Employer or Coworker.
  - **Online / Digital** — Google Search / Search Engine; Social Media (e.g., Facebook, Instagram); Online Ad; Review
    Website (e.g., Yelp, Zocdoc); Online Directory (e.g., Practo); Website / Blog; Email.
  - **Traditional Marketing** — Billboard or Out-of-Home (OOH); TV or Radio Ad; Newspaper or Magazine Ad; Print Ad or
    Flyer; Event or Health Fair.
  - **Other Sources** — Other → reveals "Please specify" textarea (placeholder "Please describe how you heard about
    us..."); unticking Other clears the text.
- **Rules:** none required. In the wizard changes are kept locally (150 ms debounce) and saved with the patient only if
  at least one box is ticked; keys: `friendOrFamily, anotherDoctorClinic, employerCoworker, googleSearch, socialMedia,
  onlineAd, reviewWebsite, onlineDirectory, websiteBlog, email, billboard, tvRadioAd, newspaperMagazine, printAdFlyer,
  eventHealthFair, other, otherDetails`. No referring-provider capture (name/NPI) despite "Another Doctor or Clinic".
- **Kit mapping:** `multiple` (grouped checkbox cards) + `field` (textarea reveal).

### 2.6 Send Registration Form dialog

- **Entry:** automatically after "Save as Draft" creates a new patient; header button "Send Registration Form" (edit,
  incomplete). 480 px, not dismissible by backdrop.
- **Layout** *(from code)*: title (outgoing_mail) **"Send Registration Form"**; text "Do you want to send the
  registration form link to the patient **(<name or "this patient">)** to complete the registration?"; radio group:
  **Email** (disabled when no e-mail) and **Phone** (disabled when no phone), the preferred one marked **"(Preferred)"**
  (Phone is preferred for Text/Phone); default = preferred channel if available, else e-mail, else phone; buttons
  **[No]** **[Yes, Send]** (disabled when the chosen channel is unavailable).
- **Actions:** Yes → e-mail `POST /patients/patient-registeration-notification/:id/resend` or SMS
  `…/:id/resend-sms` (SMS guard 1c applies only to complete registrations) → toast "Registration email sent" /
  "Registration SMS sent"; guards "Patient email is required to send the registration form by email." / "Patient phone
  number is required to send the registration form by phone."; No → wizard closes without sending.
- **Kit mapping:** **NEW: channelPicker** (choose e-mail/SMS with availability, preferred marker and fallback).

### 2.7 Credentials already registered (duplicate check)

- **Entry:** Submit of a **new** patient (not linked to a guardian) when the e-mail or phone already belongs to a user.
- **Dialog** (400 px): title "Error"; message "The following credentials are already registered:" followed by "• Email:
  <value>" and/or "• Phone Number: <value>"; [OK]. Failure of the check: "Unable to verify credentials. Please try
  again."
- **Rules:** this is the only duplicate detection: uniqueness of login credentials (e-mail, phone), not a patient
  match on name + date of birth; drafts skip it (the server may still answer 409). Family members sharing a phone must
  therefore be registered as dependents of a guardian.
- **UX notes:** no "possible duplicates" list, no way to open the existing record from the error.
- **Kit mapping:** `dialog`; redesign as **NEW: duplicateCheck** panel (matches by name + DOB + phone/e-mail with
  "open existing" / "link as dependent" / "continue").

### 2.8 External RPM registry sync panel (wizard header, edit mode)

- **Observed:** pill "<REGISTRY> Not linked" with an info (ⓘ) button and a disabled sync (⟳) button. Info menu: "Not
  linked to <registry> — Patient is not linked to <registry>. Use RPM registration to create the initial link. Initial
  <registry> link requires RPM registration from the PHR toolbar." [Refresh status].
- **States** *(from code)*: Checking… (loading) · Synced / "Linked to <registry>" (shows "Registry ID <code>") · Not
  linked · Unavailable ("<registry> status unavailable"); sync button only when not linked, and for patients only
  enabled once linked → so it is effectively never usable for patients. Calls `GET /partner-ehr/sync-status/patient/:id`;
  manual sync (write) toasts "Synced with <registry> successfully." / "<registry> sync failed.".
- **Kit mapping:** `status` pill + menu → **NEW: integrationStatus**.

---

## 3. Existing Patient search

- **Route / entry:** `/dashboard/patient/existing`; "Existing Patient" on the action page (4). No menu link.
- **Roles:** SA RC MA HP (module guard only) *(observed SA)*.
- **Purpose:** look a patient up by **name + phone together** before registering (legacy front-desk flow).
- **Layout** *(observed)*: in this session the page rendered inside the **top-navigation shell** (brand bar with text
  menu) whereas the directory and merge pages rendered with the **left icon rail** — the app shows two different
  chromes across pages/sessions (app-shell concern, noted for consistency). Title "Existing Patient", top-right
  outlined **[New Patient]** (→ wizard create); one row with **Name** (placeholder "Full Name*") · **Phone Number**
  (country +1 select + masked number) · **[Search]**; below, a large faint empty-state text **"Search Existing
  Patients"**.
- **Fields:**

  | Label | Control | Req. | Validation / message |
  |---|---|---|---|
  | Name | text (name field: letters/spaces, max 60) | ✓ | "Full Name is required." |
  | Phone Number | phone input | ✓ | "Mobile number is required" / "Mobile number is incorrect" |

- **Actions:** [Search] with an invalid form does **nothing** (no message, no request, errors only appear after
  blurring the fields) *(observed)*; valid → `GET /patients/search?name=<…>&phone=<…>` → array of patients. Result table
  (title "Existing Patients", 10 per page, options 5/10/25/50): Full Name · Email · DOB (ISO date) · City · State ·
  Clinic · Location (address) · Phone Number · Zip Code; empty → **"No Record Found"**. Row menu: View PHR (`PHR_ACCESS`,
  opens the PHR dialog 95 vw) · View Details (→ `/dashboard/patient/form/:id`) · divider · Convert to Test/Normal
  Patient · Convert to Inactive/Active Patient (same texts as 1d, **no permission checks here**; the active/inactive
  variant patches `/users/:userId {isActive}` and the test variant patches `/patients/:id`) *(from code)*.
- **States:** full-page spinner overlay while searching; **observed: the search endpoint answered HTTP 502 and the page
  showed nothing — no error message** (spinner just stops).
- **UX notes:** requires both name and phone (cannot search by MRN, DOB or partial phone), silent failures, duplicate
  of the directory search with weaker capability; status conversions without permission gating.
- **Kit mapping:** `pageHeader` + form (`field` ×2, **NEW: phoneInput**) + `dataTable` + `emptyState`. Redesign:
  fold into the directory's search + duplicate check.

## 4. Patient action landing — "Care You Can Trust"

- **Route / entry:** `/dashboard/patient/action`; "Get Started" on the welcome screen.
- **Layout** *(observed)*: centred marketing block: heading **"Care You Can Trust"**, divider bar, paragraph "Your
  health is our priority. At our clinic, we offer personalized, high-quality care in a comfortable, respectful
  environment. Whether for a check-up or ongoing care, our dedicated team is here to support your wellness journey.",
  two large buttons **[Existing Patient]** (outlined → `../existing`) and **[New Patient]** (filled → `../form/`).
- **Purpose:** kiosk-style choice between search and registration (patient-facing copy inside a staff app).
- **Kit mapping:** `pageHeader` (centered) + two `card` links.

## 5. Patient welcome screen

- **Route / entry:** `/dashboard/patient` and `/dashboard/patient/create` (both render it).
- **Layout** *(observed)*: two-column hero: left — "Welcome to <product name>" (product name in teal), tagline "We
  leverage innovative technology to provide personalized, proactive, and convenient care that puts your health
  first.", **[Get Started]** (→ `action`); right — hero illustration.
- **UX notes:** `/patient/create` does **not** create anything — it shows the marketing hero; staff reach the real
  wizard via other buttons. Candidates for removal in the new product.
- **Kit mapping:** `pageHeader` (split) + image.

## 6. Referral source pages

- **6 · Bare form** `/dashboard/patient/referral-source/:patientId` — renders only the step-5 checkbox cards (2.5) with
  no title and no buttons *(observed)*; its "load existing data" method is empty, so it always shows blank boxes.
- **6a · Patient Referral Source page** `/dashboard/patient/referral-source-page/:patientId` — centred blue title
  **"Patient Referral Source"** above the same cards *(observed)*. It loads the patient (`GET /patients/:id`) to pass
  `referralSource` to the form, but the form reads it only on init, so the saved answers do not appear *(from code;
  observed: 0 boxes ticked for a patient whose record has a referral source)*. Save path exists in code
  (`PATCH /patients/:id {patientInfo:{}, insuranceInfo:[], consent:{}, referralSource}` → snackbar "Referral source
  information saved successfully!" / "Error saving referral source information"; cancel → `/patient/all`, a wrong path)
  but **no Save/Cancel button is rendered**, so the page is read-only and inert.
- **Kit mapping:** `multiple` checkbox groups (as 2.5). Redesign: drop these routes; edit the answer inside the record.

## 7. Patient Merge

- **Route / entry:** `/dashboard/patient/merge`; top/side nav **More → Clinical → "Merge patients"** (merge icon).
  Route guard and menu item both require `MERGE_PATIENTS` — only SA has access; RC is redirected to
  `/dashboard/visits`, MA and HP to `/dashboard/service-instances` *(observed)*. (MA holds the backend permission
  `PATIENTS_MERGE_PATIENTLINKS` but cannot reach the page.)
- **Purpose:** move all linked clinical/administrative records from a duplicate ("left") patient onto the surviving
  ("right") patient. It is a **links merge**, not a demographic merge: no field-by-field choice; the left record is
  kept (not deleted or deactivated) *(from code)*.
- **Layout** *(observed)*: title "Patient Merge", subtitle "Transfer linked records from one patient to another";
  sticky action bar (shown once both patients are chosen) with **[⤵ Merge Left into Right]** and a warning line;
  two equal cards **Left Patient** / **Right Patient**, each: patient picker ("Select Patient", searchable over
  `/patients`, name with phone as secondary line, clear ×, "30 options loaded" live text), then identity facts
  **NAME / EMAIL / PHONE / DOB** (phone shown with country code, unformatted; DOB `MM/DD/YYYY`), buttons **[PHR]**
  (`PHR_ACCESS`, opens the health-record dialog) and **[Intake Form]** (opens the wizard in a view-only dialog), then
  **[⟳ Fetch Details]** → **Linked Records** panel "N total" with 8 tiles: SOAP, ORDER NOTES, APPOINTMENTS, DOCS,
  VISITS, NOTES, LETTERS, LAB/IMAGING/PROCEDURE/VACCINATION RESULTS (zero tiles greyed).
- **Fields / rules** *(from code + observed)*:
  - Choosing the same patient on both sides → toast "Cannot select the same patient in both columns" and the pick is
    cleared.
  - Fetching one side automatically fetches the other.
  - **Merge enabled only when** both chosen, different, left details fetched, and left has at least one record.
    Disabled-button tooltip: "Please select both patients" / "Cannot merge a patient with itself" / "Please fetch
    details for the left patient first to merge" / "Left patient has no records to merge"; inline warning (amber)
    "Left patient has no records to merge" *(observed)*.
  - Click guards (toasts): "Please select both patients", "Cannot merge a patient with itself", "Please fetch details
    for the left patient before merging", "Left patient has no records to merge. Please select a different patient.".
- **7a · Confirmation dialog** (500 px, merge_type icon): title **"Merge Patient Links"**; message "This will transfer
  all linked records (Visit notes, order notes, appointments, documents, visits, notes, official letters,
  Lab/Imaging/Procedure/Vaccination results) from left patient to right patient. All intake form data will not be
  merged and master lists (allergies, medications, problems, etc.) will remain unchanged for the right patient. This
  action cannot be undone. Do you want to proceed?"; [Cancel] [Merge Links].
- **API:** `GET /patients/:id` (each side), `GET /patients/:id/stats` → `{soapNotes, orderNotes, appointments, documents,
  visits, notes, officialLetters, labResults}`; write `POST /patients/merge/links {sourcePatientId, targetPatientId}` →
  counts `{soapNotes, appointments, documents, visits, notes, officialLetters, labResults, emailHistory, employees}` →
  toast "Successfully merged links. N total records transferred (a Visit notes, b appointments, c documents, d visits,
  e notes, f official letters, g lab/imaging/procedure/vaccination results)." then both sides refresh. Button label
  while running: "Merging..." with spinner.
- **Rules:** order notes are counted in the left total but not listed in the transfer message (inconsistency);
  master lists (allergies, medications, problems), intake/registration data, insurance, consents are **not**
  merged; there is no undo, no audit view, no "mark left as duplicate/inactive" step.
- **UX notes:** "Left/Right" wording instead of duplicate/survivor; no side-by-side demographic comparison; picking
  requires knowing names (no MRN shown in options); no duplicate suggestions feed this page.
- **Kit mapping:** **NEW: recordMergeView** (two record pickers, identity facts, linked-record counters, direction,
  guard rules, confirm with consequences) using `combobox`, `facts`, `meter`/stat tiles, `dialog`.

## 8. Patient card (identity banner) and "+ New patient"

- **Where:** Encounters (`/dashboard/visits`, hero "Patient Encounters — Find a patient, then start or resume their
  visit."), Order notes and Official letters worklists (toolbar: patient search "Search patient by name, MR #, or
  phone" + **[+ New patient]** (tooltip "Add New Patient") + the page's start button), and inside the encounter (visit)
  form *(observed on Encounters as RC)*.
- **Layout** *(observed)*: white card under the hero: initials avatar (navy circle, first + last initial) · **name** +
  registration status icon · action buttons on the right · contact row with icons: phone (national format) · e-mail ·
  cake "DOB: MM/DD/YYYY" · badge "Hospital #: <MRN>" (or "N/A") · insurance chips **"Primary ✓ / Secondary ✓ /
  Tertiary ✓"** (verified icon, highlighted) or **"No Primary / No Secondary / No Tertiary"** (grey, cancel icon);
  "Loading insurance status..." while loading · **last-seen chip** "📅 Last seen: <provider> · MM/DD/YYYY" (+ grey
  "Inactive" pill for inactive providers) · amber banner **"⚠ Patient has N pending payment(s)" [View]** when > 0.
- **Buttons** *(from code + observed)* — none in view mode (read-only encounter: name + status only):

  | Button | Shown when | Does |
  |---|---|---|
  | Email Patient Intake Form (outlined, email icon) | registration incomplete | disabled with tooltip "Patient email address is missing" when no e-mail; confirm "Email Patient Intake Form — Send the patient intake form link to "<name>"?" [Cancel][Send] → registration e-mail endpoint → toast "Patient intake form email sent" |
  | Patient Form (filled, assignment icon) | encounter not started, or started today/future | opens the wizard as a full-screen dialog in **edit** mode; on close the card and insurance chips reload |
  | Update Insurance (health_and_safety icon) | encounter started and its date is in the past | opens 10 |

- **Start encounter rule** *(observed + from code)*: the toolbar "Start encounter" is disabled until a patient with a
  **complete registration** is selected; tooltip: "Please select a patient first" · "Validating patient information..."
  · **"Please ensure patient information is complete before starting visit"** · "Start the patient visit" · "Visit has
  already been started" · "Starting visit...". Starting creates the visit (`POST /visit {patientId}`) and opens the
  encounter dialog (Encounters group).
- **+ New patient:** opens the wizard (2) as a 95 vw × 95 vh dialog in create mode (observed buttons [Save as Draft]
  [Next]); closing with Esc is allowed (no unsaved-changes prompt); when it returns a patient, that patient becomes the
  selection.
- **API:** `GET /patients/:id`, `GET /patients/:id/insurance-status-all[?visitId]` → `{primary:{exists}, secondary:
  {exists}, tertiary:{exists}}`, `GET /patients/:id/pending-payments` → `{count}`; patient search `GET /patients?page&
  per_page=30&searchString`.
- **UX notes:** the card is the closest thing to a patient banner but omits age, sex, allergies, alerts, preferred
  language/interpreter, guardian, balance amount; insurance chips show presence only (not eligibility status);
  tooltip overlaps the card buttons.
- **Kit mapping:** **NEW: patientBanner** (identity banner: avatar, name + status, key facts, coverage chips,
  last-seen, alerts, contextual actions) built from `avatar`, `facts`, `status`, buttons.

### 8a. Pending Payments dialog

- **Entry:** patient card banner [View]. 720 px.
- **Layout** *(from code)*: header (amber warning icon) **"Pending Payments"** / "Review all pending payments. Click a
  row to open the encounter." · close ×; table header ENCOUNTER # · ENCOUNTER DATE · AMOUNT PENDING (right aligned);
  rows are buttons: "#0042" style encounter number (4-digit zero pad) or "N/A", payment type (title case) under it,
  date, amount `$1,234.56` (amber, bold); scroll after ~8 rows; footer "Total pending: **$x** across N payment(s)"
  [Close]. States: spinner; "Failed to load pending payments." (red box); empty "No pending payments.".
- **Actions:** row click closes the dialog and reloads the encounter form with that visit.
- **API:** `GET /patients/:id/pending-payments/summary` → `{totalPending, encounterCount, encounters[{paymentIntentId,
  visitId, visitNumber, visitDateInt, paymentType, amountPending}]}`.
- **Kit mapping:** `dialog` + `dataTable` (clickable rows) + total line (`priceSummary` simple tier).

## 9. View Insurance Data (encounter snapshot)

- **Entry:** encounter form button "View Insurance Data" (disabled until the encounter is started) *(from code)*.
  1400 px / 90 vw.
- **Layout:** sky-blue header with eye icon, title **"View Insurance Data"**, patient name subtitle, close; info banner
  "This is the insurance information that was captured at the time of the encounter."; read-only insurance cards
  (2.2b, no placeholders); footer [✓ Close]. States: "Loading insurance data..."; empty **"No Insurance Data Available
  — No insurance information was captured at the time of this encounter."**
- **API:** `GET /visit/:visitId` → `insuranceSnapshot` (JSON string of coverage array).
- **Kit mapping:** `dialog` + coverageCard (read-only).

## 10. Update Insurance Information (encounter snapshot)

- **Entry:** patient card "Update Insurance" inside a started, past-dated encounter. 90 vw × 90 vh.
- **Layout:** title **"Update Insurance Information"**; encounter line "Encounter (0042) - <patient name> (MR#:
  <MRN>)" and "Created: MM/dd/yyyy, h:mm a"; description "Update the insurance information for this encounter.
  Changes will only affect this encounter's data."; the insurance step (2.2, with placeholders); [Cancel] [Save
  Changes] ("Saving..." with spinner).
- **Rules / API:** loads the payer list first ("Failed to load insurance companies"), parses the snapshot ("Failed to
  parse insurance snapshot data"); invalid → "Please fill in all required insurance fields"; save `PATCH
  /patients/visit/insurance-snapshot {visitId, insuranceInfo:[{insuranceInfoId, coverageStatus, coverageType,
  classValue, companyName, memberId, groupNumber, planName, stateId, expiryDateInt, activeDateInt,
  patientRelationshipCode (default 1), relationFullName, relationDobInt, copayAmount, coInsurancePercent,
  eligibilityLastCheckedTime, coverageAndBenefits, insuranceType, ezClaimInsuranceId, deductibleMet,
  yearlyDeductible}]}` → toast "Insurance snapshot updated successfully" → the encounter reloads. Permission in the
  data: `PATIENTS_UPDATE_VISITINSURANCESNAPSHOT` (all four roles hold it) *(inferred mapping)*.
- **Kit mapping:** `dialog` (full) + coverageCard list.

## 11. Edit Insurance (appointment snapshot) — legacy

- **Status:** component exists and is exported, but no code path opens it *(from code)*.
- **Content:** drawer-style dialog (overlay click cancels) "Edit Insurance" with the insurance step (2.2) and [Cancel]
  [Save Changes]/"Saving..."; loads `appointment.insuranceInfoSnapshot`; save → `PATCH /appointments/:id
  {insuranceInfoSnapshot: <JSON string>, isConfirmed?}` → "Insurance information updated successfully"; errors "Error
  loading insurance data", "Error preparing data for save", "Please fill in all required fields". Includes a
  per-card "verified" flag service.
- **Note:** appointments, encounters and the patient each keep their own copy of coverage (snapshot JSON) — three
  sources of truth.

## 12. Last seen provider (cell and banner)

- **Cell** (directory column, 180 px): provider display name; grey pill "Inactive" when the provider account is
  inactive; second line date `MM/DD/YYYY`; "–" when the patient has never been seen.
- **Banner/chip** (patient card): green rounded chip with calendar icon: "Last seen: <name> [Inactive] · <date>";
  hidden when unknown.
- **Data:** `lastSeenProvider{doctorId, displayName, isActive, lastSeenDateInt}` on list rows and the patient card
  *(observed shape)*. In the sample of 50 rows, 18 had a last-seen provider.
- **Kit mapping:** **NEW: personCell** (name + secondary line + inline status pill); chip → `status` (pill, info tone).

## 13. Registration status icon

- Icon 20 px: **complete** = green `check_circle_outline`, tooltip "Registration Complete"; **incomplete** = amber
  `warning`, tooltip "Registration Incomplete" *(observed)*. Rule in 1 (consent acknowledged + signed/uploaded
  document). Used in the directory and on the patient card.
- **Kit mapping:** `status` (icon + text for accessibility; today colour/icon only with a hover tooltip).

## 14. Communication Details dialog

- **Entry:** PHR "Patient Interactions" list (columns Interaction Type, Interaction Details, User, Created At), rows of
  type communication *(from code; the list belongs to the PHR group)*. 650 px.
- **Layout:** title **"Communication Details"**; sections with icons: **Subject** (text or "No subject provided"),
  **State** — coloured badge: SENT (green, check_circle), WAITING (orange, schedule; also the default), FAILED (red,
  cancel); **Description** — rendered e-mail HTML preview (body extracted, styles kept, sanitised) or "No description
  provided"; [Close].
- **Kit mapping:** `dialog` + `facts` + `status` + **NEW: messagePreview** (safe HTML e-mail preview).

## 15. E-mail / delivery status badges

- **Communication History table** (`email-settings`, title "Communication History"; `GET /communication-history?page&
  per_page&sort&order&searchString`; columns From · To · Subject · Channel · Status · Created At · Updated At; search,
  refresh, column filters; empty "No communication history found"; row menu **"Send Email"** disabled unless
  `resendable` → `POST /notification-v2/deliveries/:id/resend`) uses the **status badge** (180 px pill, capitalised):
  SENT / COMPLETED green; WAITING / PENDING / PROCESSING grey with indigo text; FAILED / SKIPPED red; SUPERSEDED /
  CANCELLED / CANCELED slate; CONFIRMED blue; NO_SHOW red with warning icon; NEW with fiber_new icon *(from code)*.
- **Order-note e-mail badge:** SENT "Emailed to patient", PENDING "Email sending", FAILED "Email failed".
- **Kit mapping:** `status` (pill) with a shared tone map.

## 16. Patient Events timeline (RPM)

- **Entry:** RPM AI dashboard (`/dashboard/rpm-ai`, `RPM_AI_VIEW_DASHBOARD`, strict) — patient row *(from code only;
  no test role can open it)*.
- **Layout:** title "Patient Events - <patient name>"; toggle **[Grouped] [Ungrouped]**; close ×; vertical timeline:
  dot + line, card with category ("Escalation Change" / "Patient Transferred"), timestamp (locale date + HH:MM), title,
  state transition chips "from → to" (NO_ESCALATION default grey, L1 low, L2 medium, L3/L4 high), active range line
  ("Escalation level remained L2 from <t1> to <t2|Present>" / "Assignment remained … from … to …"), body text; in
  grouped view **"See grouped history (n)" / "Hide grouped history (n)"** expands similar events. Empty "No events
  found for this patient."; loading "Loading event timeline...". Live refresh: reloads on an RPM manual-escalation
  event for this patient and on reconnect.
- **API:** `GET /rpm-events/events-by-id/:patientId` → `[{eventId, category, timestamp, title, body, from, to,
  similarEvents[]}]`.
- **Kit mapping:** **NEW: timeline** (grouped/ungrouped, state-transition chips, live updates) — reusable for audit
  trails.

## 17. Patient-Doctor Dialog (transcript editor)

- **Note:** despite the selector name this is **not** "assign provider" — it is a plain editor for the doctor–patient
  conversation lines used by the visit note *(from code)*.
- **Layout:** title "Patient-Doctor Dialog"; textarea (15 rows, placeholder "Enter patient doctor dialog...");
  [Close] [Save]. Lines are split by newline, blanks dropped; Save returns the lines to the caller (no API here).
- **Kit mapping:** `dialog` + `field` (textarea).

## 18. Generic export dialog / export-section dialog ("export to master list")

- **Purpose** *(from code)*: export items found in a visit-note section (allergies, medications, problems,
  vaccinations, family/surgical/social history …) into the patient's **master lists**, with duplicate detection.
- **Layout:** title (+ optional icon) and description; tab **"Items to Export (checked/total)"**: "Select All (x of y
  selected)" (indeterminate state), item cards with checkbox, name, optional **source badge**, field lines (icon,
  label, value; changed fields shown "old → new"), notes, warnings (⚠); badges **"Already exists"** (disabled, or a
  custom reason / "Not exportable"), **"Reactivate Inactive Item"**, **"Update existing item"**; optional second tab
  **"Master List"** embedding the live list (refreshes counts when it changes); actions [Cancel] [Export] (custom
  label/icon; "Exporting..." with spinner; disabled when nothing checked). Empty "No items found to export."; toasts
  "Please select at least one item to export.", success "Successfully exported N item(s)." (or a custom message with
  {count}), error "Failed to export items. Please try again.". The **section** variant wraps any export component with
  header icon/title and [Cancel] [⬆ Export (n)].
- **Rules:** duplicates by configurable fields (case-insensitive) or a compare function; inactive matches can be
  reactivated; active matches can be updated when fields changed; some sources unchecked by default.
- **Kit mapping:** **NEW: reconcileList** (import/merge items into a list with duplicate, reactivate and update
  states) — also fits medication reconciliation and lab-result import.

## 19. File upload control

- **Behaviour** *(from code)*: label (+ red * when required); drop zone "Click or drag and drop your file here",
  "Document File *", "Accepted formats: <list>", "Maximum file size: <n MB>"; while uploading "Uploading <file>...";
  done: file card (name, size, "✓ Document uploaded successfully", green check, remove ×, [+ Replace File]); errors
  "Invalid file type. Please upload: <list>", "File size (<a>) exceeds maximum allowed size (<b>)", "Failed to upload
  file. Please try again."; info toast "Document uploaded successfully". Default accept `.pdf,.jpg,.jpeg,.png,.webp`;
  uploads immediately `POST /documents/upload` (multipart file, name "<CATEGORY> - <file>", category) → `{url,
  documentId}`; files are viewed through authenticated `…/show` and `…/download` URLs.
- **Kit mapping:** **NEW: documentUpload** (see Reusable elements).

---

## Flows

### F1. Register a new patient (front desk)

```mermaid
flowchart TD
  A[Directory / Encounters / Calendar] -->|Register patient / + New patient| B[Wizard step 1: Patient Information]
  B --> C{Quick or full?}
  C -->|quick| D[Save as Draft: needs first + last name, phone, contact method, e-mail if method = Email, relationship on each insurance card]
  D -->|POST /patients| E[Send Registration Form dialog: Email or Phone, preferred marked]
  E -->|Yes, Send| F[Registration link sent by e-mail or SMS; SMS guard may offer e-mail fallback]
  E -->|No| G[Back to directory: status Incomplete]
  F --> G
  G -.patient completes portal intake: consent + INTAKE_FORM document.-> H[Status Complete]
  C -->|full| I[Steps 2-5: insurance cards, pharmacies, consent ack + document, referral]
  I --> J[Submit]
  J --> K{All steps valid and consent document present?}
  K -->|no| L[Jump to first invalid step + toast]
  L --> I
  K -->|yes| M{New and not linked to a guardian?}
  M -->|yes| N[credential-check e-mail + phone]
  N -->|taken| O[Error dialog: credentials already registered]
  N -->|free| P[POST /patients]
  M -->|no / edit| P2[POST or PATCH /patients]
  P --> H
  P2 --> H
  H --> Q[Encounters: Start encounter enabled]
```

### F2. Registration status (derived, not stored)

```mermaid
stateDiagram-v2
  [*] --> QuickRegistered: Save as Draft without date of birth
  [*] --> Incomplete: Save as Draft with date of birth
  QuickRegistered --> Incomplete: staff edit adds date of birth
  Incomplete --> Complete: Submit/Save and Exit with acknowledgement + consent document (staff), or patient finishes portal intake
  QuickRegistered --> Complete: same
  Complete --> Complete: Save and Exit (edit)
  note right of Complete
    Complete = consent.confirmAccuracy AND (signatureUrl OR documentUrl OR documents[] not empty)
    Guard elsewhere: Start encounter requires Complete
  end note
```

### F3. Patient account and record flags

```mermaid
stateDiagram-v2
  state "Active / Inactive" as AI {
    [*] --> Active
    Active --> Inactive: Convert to Inactive (UPDATE_PATIENT_STATUS + PATIENTS_CREATE_PATIENT, confirm "Deactivate")
    Inactive --> Active: Convert to Active (same perms, confirm "Activate")
    Inactive --> Active: any wizard save (sends user.isActive = true)
  }
  state "Regular / Test" as RT {
    [*] --> Regular
    Regular --> Test: Convert to Test (VIEW_TEST_USER, patient active)
    Test --> Regular: Convert to Normal (VIEW_TEST_USER, patient active)
  }
  state "Portal account" as PA {
    [*] --> NotActivated
    NotActivated --> LinkIssued: Send Activation Link e-mail/SMS or Generate (copy) — not for dependents or inactive patients
    LinkIssued --> Activated: patient opens /patient/activate?token=… (portal)
    Activated --> Activated: further sends rejected (USER_ALREADY_ACTIVATED)
  }
```

### F4. Guardian / dependent link

```mermaid
stateDiagram-v2
  [*] --> Independent
  Independent --> Dependent: tick "Link account to guardian" + pick guardian, then save
  Dependent --> Dependent: change attempted → GUARDIAN_LINK_LOCKED
  note right of Dependent
    Guardian must be a patient, not a child, not self, active, and (when the dependent is activated) activated.
    A patient with dependents cannot become a dependent.
    Dependent copies the guardian's phone, e-mail, contact method, SMS + terms consents (locked),
    is exempt from the SMS-consent requirement and from the credential uniqueness check,
    and cannot receive activation links (parent account used instead).
  end note
```

### F5. Insurance coverage card lifecycle (per priority)

```mermaid
stateDiagram-v2
  [*] --> Placeholder: "Add Primary Insurance" (next priority only)
  Placeholder --> Editing: Add details Manually
  Placeholder --> Editing: Extract with AI (card images / PDF)
  Editing --> Placeholder: remove × (confirm) — lower priorities shift up
  Editing --> Saved: wizard save (Draft or Submit)
  Saved --> Saved: edit fields / eligibility auto-fill
  Saved --> Draft: Status = Draft (badge)
  Draft --> Saved: Status = Active
  Saved --> History: Status = Cancelled or Entered in error (confirm) + save
  Draft --> History: same
  History --> [*]
```

### F6. Eligibility check (per card)

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Warning: patient DOB missing / relationship missing / subscriber name+DOB missing
  Warning --> Idle: prerequisite fixed
  Idle --> Checking: 3 s after a relevant change and all prerequisites met (member ID >= 6, payer has eligibility ID, new combination)
  Checking --> Active: isActive (auto-fill applied, fields locked, "EB*1 Active" when present)
  Checking --> Inactive: not active (auto-fill cleared)
  Checking --> Error: rejected / no_active_coverage / request failed
  Active --> Checking: Re-check (manual)
  Inactive --> Checking: Re-check
  Error --> Checking: Re-check
  Active --> Idle: relationship changed (result + auto-fill cleared)
```

### F7. Send a patient notification (registration link, activation link, payment link, telehealth link)

```mermaid
flowchart TD
  S[Staff picks channel] --> E{E-mail?}
  E -->|yes| M[POST …/resend — toast]
  E -->|no: SMS| R{Registration complete?}
  R -->|no| SMS[POST …/resend-sms]
  R -->|yes| G{method = TEXT and smsConsent and not unsubscribed?}
  G -->|yes| SMS
  G -->|no| B[Dialog: Error: SMS Notification blocked]
  B -->|Send via Email| M
  B -->|Cancel| X[nothing sent]
```

### F8. EHI export

```mermaid
flowchart TD
  A[Row menu Export EHI] --> C1[Confirm: Start Export] --> P1[POST /ehi-export/patient/:id]
  B[Toolbar Export EHI n] --> D{n <= 25?}
  D -->|yes| C2[Confirm] --> P2[POST /ehi-export/patients]
  D -->|no| R[Reason dialog: reason required, admins notified] --> P3[POST /ehi-export/patients with reason]
  P1 & P2 & P3 --> Q[Toast: queued — track in Settings → EHI Export]
  Q --> J[Job: Pending → Processing → Completed or Failed; Cancelling → Cancelled; Completed → Expired]
```

### F9. Merge patient links (Super Admin)

```mermaid
flowchart TD
  L["Pick left = duplicate"] --> R["Pick right = survivor"]
  R --> F["Fetch Details: GET /patients/:id/stats both sides"]
  F --> G{"left has records and left != right?"}
  G -->|"no"| W["Merge disabled + reason tooltip / warning"]
  G -->|"yes"| C["Confirm #quot;Merge Patient Links#quot; — cannot be undone"]
  C -->|"Merge Links"| P["POST /patients/merge/links"]
  P --> T["Toast with counts; both sides refresh; left record remains with 0 links"]
```

### F10. Start an encounter (cross-module guard)

```mermaid
flowchart LR
  A[Encounters: search patient] --> B[Patient card + insurance chips + last seen + pending payments]
  B --> C{Registration complete?}
  C -->|no| D[Start encounter disabled — tooltip; Email Patient Intake Form / Patient Form offered]
  C -->|yes| E[Start encounter → POST /visit → encounter dialog]
```

---

## Entities

Types: `uuid` = string id; `dateInt` = integer `YYYYMMDD`; `iso` = ISO-8601 string. "Req." = required by the staff UI
on full Submit (D = also for Save as Draft). Sources: observed API shapes (`GET /patients`, `GET /patients/:id`,
`GET /Insurance-info/patient/:id`, lookups) + payloads in code.

### Patient (record, `GET /patients/:id`)

| Field | Type | Req. | Enum / format | Relation / notes |
|---|---|---|---|---|
| patientId | uuid | sys | | PK |
| hospitalNo | string | sys | MRN `AAA-0000000` (prefix + 7-digit sequence) | system-generated, read-only |
| clinicId / clinic{id,name} | uuid / object | ✓ (edit) | | → Clinic (registering / home clinic) |
| user | object | ✓ | | → User (1:1, login identity; see below) |
| preferredContactMethod | enum | ✓ D | EMAIL, TEXT, PHONE (PHONE not selectable in UI; null in legacy rows) | |
| smsConsent | boolean | ✓ when TEXT | | locked once true |
| termsAndConditionsConsent | boolean | ✓ when TEXT | | locked once true |
| smsSubscription | boolean | sys | false = patient replied STOP | blocks SMS sends |
| insuranceStatus | enum | sys | INSURED, UNINSURED | derived from coverage |
| guardianUserId | uuid / null | | | → User of the guardian patient; set once (locked) |
| guardian | object / null | sys | `{userId, fullName, firstName, lastName, patient{patientId}}` | read model |
| isChild | boolean | sys | | true for dependents |
| hasDependents | boolean | sys | | |
| birthSex | enum / null | | MALE, FEMALE, UNKNOWN, ASKED_BUT_UNKNOWN, OTHER | |
| clinicalSex | enum / null | | MALE, FEMALE | |
| patientRaces | `[{race}]` | | AMERICAN_INDIAN_OR_ALASKA_NATIVE, ASIAN, BLACK_OR_AFRICAN_AMERICAN, NATIVE_HAWAIIAN_OR_OTHER_PACIFIC_ISLANDER, WHITE, OTHER_RACE, ASKED_BUT_UNKNOWN (exclusive) | child rows |
| patientEthnicities | `[{ethnicity}]` | | HISPANIC_OR_LATINO, NOT_HISPANIC_OR_LATINO, ASKED_BUT_UNKNOWN (exclusive) | child rows |
| otherEthnicity | string | | free text (no UI) | |
| tribalAffiliation | enum / null | | AGUA_CALIENTE, CHEROKEE_NATION, CHEYENNE_AND_ARAPAHO, CHICKASAW_NATION, CHOCTAW_NATION_OF_OKLAHOMA, COMANCHE_NATION, EASTERN_BAND_OF_CHEROKEE, HUALAPAI, JENA_BAND_OF_CHOCTAW, MISSISSIPPI_BAND_OF_CHOCTAW, NAVAJO_NATION, ONONDAGA_NATION, PAIUTE_SHOSHONE_FALLON, UNITED_KEETOOWAH_BAND_OF_CHEROKEE, NATIVE_VILLAGE_OF_AFOGNAK | |
| preferredLanguage1/2/3 | string / null | | ISO 639-1 (alpha-2) codes, ordered | → Language lookup |
| consent | object | ✓ (Submit) | `{confirmAccuracy: bool, signatureUrl, documentUrl, signatureDate}` | → Consent |
| documents | `[{documentCategory, documentName, pdfUrl, createdAt}]` | | documentCategory INTAKE_FORM (observed) | → Document |
| pharmacyInfo | `[PharmacyInfo]` | | | 0..n |
| insuranceHistory | `[{insuranceType, companyName, memberId}]` | sys | | summary of past coverage (differs from the history endpoint) |
| referralSource | object / null | | 16 booleans + otherDetails | → ReferralSource |
| referredProgram | null (unknown enum) | sys | | RPM programme enrolment *(inferred)* |
| localRpm | boolean | sys | | RPM flag |
| partnerEhrPatientId | string / null | sys | | external RPM device-registry id |
| scriptSurePatientId | string / null | sys | | external e-prescribing id (list model) |
| lastSeenProvider | object / null | sys | `{doctorId, displayName, isActive, lastSeenDateInt}` | → Provider (list rows) |
| isEmail / isSms | boolean | create only | | "send registration notification by" flags in the create payload |

### User (embedded `patient.user`)

| Field | Type | Req. | Enum / format | Notes |
|---|---|---|---|---|
| userId | uuid | sys | | login identity, also used for guardian links |
| firstName / lastName | string | ✓ D | letters + spaces, ≤ 60 | |
| suffix | string / null | | free text (lookup suggestions) | |
| fullName | string | sys | first + last | |
| email | string / null | ✓ when EMAIL | e-mail; unique among users | credential |
| phoneNumber | string | ✓ D | digits incl. country code (`1` + 10 digits for US) | credential, unique among users |
| dateOfBirthInt | dateInt | ✓ | ≤ today, 1900–2100 | absent ⇒ "quick register" |
| gender | string | ✓ | MALE, FEMALE, UNKNOWN, or free text when "Other" | |
| deceasedBoolean / deceasedDate / deceasedNotes | bool / iso / string | | date ≤ today | date/notes only when deceased |
| interpreterRequired | boolean | | | |
| emergencyContactName | string | ✓ | letters + spaces | |
| emergencyContactPhone | string | ✓ | phone digits | |
| emergencyContactRelation | string | ✓ | SPOUSE, PARENT, or free text when "Other" | |
| address | string | ✓ | ≤ 150, single line | |
| cityId / city{cityId,name} | uuid | ✓ | | → City (filtered by state) |
| stateId / state{stateId,name} | uuid | ✓ | | → State |
| zip | string | ✓ | exactly 5 digits | |
| isActive | boolean | sys | | Active/Inactive status |
| isUserActivationPerformed | boolean | sys | | portal account activated |
| isTestUser | boolean | sys | | Test vs Regular record |
| createdAt | iso | sys | | "Registration Date" |

### InsuranceInfo (coverage; `GET /Insurance-info/patient/:id`, payload `insuranceInfo[]`)

| Field | Type | Req. | Enum / format | Notes |
|---|---|---|---|---|
| insuranceInfoId | uuid | sys | | |
| insuranceType | enum | ✓ | PRIMARY, SECONDARY, TERTIARY (one card each, ordered) | priority |
| companyName | string | ✓ | must equal a payer name | |
| ezClaimInsuranceId | string / null | | payer UUID from the billing system | → Payer |
| coverageType | enum / null | | CI, MC, BL, MB, MA, MEDICARE (1), MEDICARE_HMO (111), MEDICARE_PPO (112), MEDICARE_POS (113), MEDICARE_FEE_FOR_SERVICE (121), MEDICARE_DRUG_BENEFIT (122), MEDICAID (2), OTHER_GOVERNMENT (3), PRIVATE_HEALTH_INSURANCE (5), BLUE_CROSS_BLUE_SHIELD (6), MANAGED_CARE_UNSPECIFIED (7), SELF_PAY (81), OTHER (9) | claim filing indicator |
| memberId | string | ✓ | ≥ 6 chars | |
| groupNumber | string / null | | | |
| planName | string / null | | | |
| classValue | string / null | | "plan class value (plan id)" | |
| stateId | uuid / null | | | → State (no UI field today) |
| coverageStatus | enum / null | | ACTIVE, CANCELLED, DRAFT, ENTERED_IN_ERROR | CANCELLED / ENTERED_IN_ERROR → history |
| activeDateInt / expiryDateInt | dateInt / null | | | AI default expiry = 31 Dec current year |
| patientRelationshipCode | int | ✓ D | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 53, 99 (labels in 2.2b) | subscriber relationship |
| relationFullName / relationDobInt | string / dateInt | ✓ when code ≠ 1 | | subscriber |
| copayAmount | number | | default 0 | |
| coInsurancePercent | number / null | | | |
| yearlyDeductible / deductibleMet | number | | PRIMARY only | remaining = yearly − met (UI field "Deductible Remaining") |
| coverageAndBenefits | string / null | | free text | |
| eligibilityLastCheckedTime | iso / null | | | |
| isVerified | boolean / null | | | legacy "verified" flag |
| cardFrontUrl / cardBackUrl | string / null | | document URLs | card images |
| createdAt / updatedAt | iso | sys | | |
| statusChangedAt | iso | sys (history) | | history records |

### Payer (billing system, `GET /ezclaim/payers` → `{Data:[…], TransactionId}`)

`PayName` (display, "Empty Payer" pinned first) · `PayState` (2-letter state) · `UUID` · `payEligibilityPayerID` ·
`payExternalID` · `PayClaimFilingIndicator` (→ coverageType). A second endpoint `GET /ezclaim/loadPayers` is called
on app start.

### EligibilityCheck (`/trizetto/eligibility-history`) and EligibilityResponse

- History record: `checkedAt (iso)`, `coverageStatus (active|inactive|rejected|no_active_coverage)`,
  `coverageStatusLabel`, `companyName`, `insuranceType`, `patientName`, `checkedByUserName`, `responseJson`
  (EligibilityResponse), `insuranceInfoId`, `patientId` *(from code)*.
- EligibilityResponse: see 2.2b (isActive, coverageStatus, bannerMessage, message, successCode,
  eligibilityLastCheckedTime, autoFill{…}, details{payerName, payerId, subscriber{…}, dependent{…}, pcpName, pcpNpi,
  benefits[{serviceTypeCode, info, benefitAmount, percent, coverageLevel, inPlanNetworkIndicator,
  timePeriodQualifier, messages[], planSponsorName}]}).

### PharmacyInfo

`pharmacyInfoId (uuid)`, `pharmacyName (✓, ≤ 200)`, `pharmacyAddress (≤ 300)`, `cityId ✓ / city{}`, `stateId ✓ /
state{}`, `zip (✓, 5 digits)`, `pharmacyPhoneNumber (≤ 20)`, `pharmacyFaxNumber (≤ 20)`; 0..n per patient, ordered
"Pharmacy 1…n", no preferred flag.

### Consent and Document

- Consent: `confirmAccuracy (bool)`, `documentUrl`, `signatureUrl`, `signatureDate` (`GET /consent/patient/:id`).
- Document (upload): `POST /documents/upload` → `{url, documentId}`; categories seen: `CONSENT`, `INSURANCE_CARD`,
  `OTHER` (default), `INTAKE_FORM` (patient documents). Files served at `<url>/show` and `<url>/download`.

### ReferralSource

Booleans `friendOrFamily, anotherDoctorClinic, employerCoworker, googleSearch, socialMedia, onlineAd, reviewWebsite,
onlineDirectory, websiteBlog, email, billboard, tvRadioAd, newspaperMagazine, printAdFlyer, eventHealthFair, other` +
`otherDetails (string, only when other)`; grouped as Word of Mouth / Online / Traditional / Other.

### Lookups

- State `{stateId, name}` (`/public/lookups/states`, paged, `searchString`, `filters={"ids":[…]}` to resolve).
- City `{cityId, name}` (`/public/lookups/cities?stateId=`), paged 30.
- Language (`/public/lookups/languages`, id `alpha2`, label `nameWithFlag`).
- Suffix `[{value}]` (`/public/lookups/suffixes`).
- Clinic `{id, name}` (`/clinic`).

### Derived / operational read models

| Entity | Shape | Used by |
|---|---|---|
| Patient list row | `{patientId, hospitalNo, clinicId, clinic, preferredContactMethod, smsConsent, termsAndConditionsConsent, smsSubscription, guardianUserId, isChild, user{userId, email, firstName, lastName, suffix, fullName, phoneNumber, dateOfBirthInt, gender, isActive, isUserActivationPerformed, isTestUser, createdAt}, consent{confirmAccuracy, signatureUrl, signatureDate}, documents[], lastSeenProvider}` + `meta{total,count,per_page,page,pages}` | directory, pickers |
| InsuranceStatusAll | `{primary:{exists}, secondary:{exists}, tertiary:{exists}}` (`/patients/:id/insurance-status-all[?visitId]`) | patient card chips |
| PendingPayments | count `{count}`; summary `{totalPending, encounterCount, encounters[{paymentIntentId, visitId, visitNumber, visitDateInt, paymentType, amountPending}]}` | patient card, 8a |
| PaymentHistory | `[{visitId, visitDateInt, status, invoice{invoiceNumber, totalAmount}, services[], paymentRecords[{paymentDate, amount (±), paymentType, notes}]}]` | 1g |
| PatientStats | `{soapNotes, orderNotes, appointments, documents, visits, notes, officialLetters, labResults}` | merge |
| MergeResult | `{soapNotes, appointments, documents, visits, notes, officialLetters, labResults, emailHistory, employees}` | merge |
| EhiExportJob | `{ehiExportJobId, scope: SINGLE_PATIENT\|SELECTED_PATIENTS\|ALL_PATIENTS, status: PENDING\|PROCESSING\|CANCELLATION_REQUESTED\|COMPLETED\|FAILED\|CANCELLED\|EXPIRED, reason?}` | 1e/1f, Settings |
| ActivationLink | `{activationLink}` or `{token, expiresAt}` | 1a |
| CredentialCheck | request `{credentialsType: EMAIL\|PHONENUMBER, credential, excludeUserId?}` → `{exists}` | 2.7 |
| RegistrySyncStatus | `{linked, partnerEhrId, message}` | 2.8 |
| RpmEvent | `{eventId, category: CONDITION_CHANGE\|PATIENT_TRANSFERRED, timestamp, title, body, from, to, similarEvents[]}`; escalation levels NO_ESCALATION, L1–L4 | 16 |
| CommunicationHistory row | `{sender, receiver, subject, channel, status, createdAt, updatedAt, resendable, notificationRecipientDeliveryId}` | 15 |
| Encounter insurance snapshot | JSON string of InsuranceInfo[] on `visit.insuranceSnapshot` and `appointment.insuranceInfoSnapshot` | 9, 10, 11 |

---

## Reusable elements

Kit elements used as-is: `pageHeader` (banner/split), `dataTable` (+ selection, sticky first column, server paging),
`pagination`, `filters` (chip bar — missing in the reference app), `combobox`, `field`, `choice`/`multiple`,
`steps`, `dialog` (modal, side sheet, full screen), `tabs` (segmented), `card`, `facts`, `status`, `emptyState`,
`avatar`, `meter`, `chart`, `calendar` (date range in the billing report), `toggle`. New generic elements this module
needs:

### NEW `recordPicker` — person/record search combobox with create-new
- **Purpose:** find and select one record (patient, guardian, provider, payer) from a large server list, or create it.
- **Props:** `source` (endpoint/entity), `query` params (`searchString`, page size 30, infinite scroll), `primary`
  (name) and `secondary` lines (phone, MRN, DOB → age), `exclude` (ids, e.g. self/children), `filters`, `createNew`
  (label "+ New patient", opens the registration wizard and selects the result), `recent` picks, `value` resolution by
  ids, `disabledReason` per option (e.g. "already a dependent").
- **Variants:** inline field; toolbar search (worklists); two-up (merge); with "create new" footer.
- **States:** idle, loading first page ("Loading options"), loading more, empty ("No matches — create new?"), error
  ("Options could not be loaded" + retry), selected chip with clear ×, disabled.
- **A11y:** ARIA combobox/listbox, live region "n options loaded", highlighted matches, keyboard (↑↓ Enter Esc),
  secondary line read out.
- **Reuse:** Encounters / Order notes / Official letters toolbars, appointment booking, guardian link, merge,
  referrals, any relation picker. Kit: professional tier of `combobox`.

### NEW `addressBlock` — address with cascading lookups
- **Purpose:** one consistent address entry: line(s), state → city cascade, ZIP.
- **Props:** `country` (default US), `lines` (1–2), `requireZip5|zip+4`, lookups (states, cities by state, server
  search, paging), optional ZIP-first autofill and address verification, `readonly`.
- **Behaviour:** city disabled until state; city cleared when state changes; ZIP digits only; consistent messages
  ("ZIP Code is required.", "Enter a 5-digit ZIP code").
- **States:** empty, partially filled, invalid, verified, read-only (one-line rendering).
- **A11y:** grouped fieldset with legend; `autocomplete` tokens (`address-line1`, `postal-code`…).
- **Reuse:** patient address, pharmacy, clinic, staff, external providers, insurance subscriber, billing.

### NEW `phoneInput`
- **Props:** country list (US default; configurable), mask per country, `required`, uniqueness check hook
  (`credential-check`), `allowExtension`, display format (national) vs stored (E.164).
- **States/messages:** required, incorrect length, already registered, disabled (locked from guardian).
- **A11y:** `type=tel`, `autocomplete=tel`, country as a labelled select, mask not blocking screen readers.
- **Reuse:** patient, emergency contact, pharmacy phone/fax, staff, existing-patient search.

### NEW `dateInput` — segmented typed date
- **Props:** `min`/`max` (e.g. DOB ≤ today), `yearMode` (past/future 2-digit expansion), plausible year range,
  calendar popover (kit `calendar` simple tier), `required`.
- **Behaviour:** MM/DD/YYYY segments, Tab/←/→ or "/" moves between segments, ↑/↓ steps, paste of 8 digits, invalid
  day/month messages, range message ("Date must be on or before …").
- **A11y:** each segment a spinbutton with label; error linked by `aria-describedby`.
- **Reuse:** DOB, subscriber DOB, deceased date, coverage dates, report date ranges.

### NEW `choiceWithOther` and `exclusiveOption`
- `choiceWithOther`: radio/pill group where "Other" reveals a required "Specify" text; stores the free text (gender,
  relationship). `exclusiveOption`: in a multi-select, an option ("Asked but unknown", "Declined") that clears and
  disables the others after a confirm.
- **Reuse:** demographics (race, ethnicity, gender identity, pronouns), intake questionnaires, SDOH screens.

### NEW `consentBlock`
- **Purpose:** capture and show consents with legal text, links, timestamps and lock state.
- **Props:** list of consents `{key, text (rich, with links), required (when), lockedWhenTrue, source (staff |
  portal | guardian), timestamp, version}`; opt-out state (e.g. SMS unsubscribed → instruction "reply START");
  attached document slot (signed form) with acknowledgement consistency rule; optional signature pad.
- **States:** pending, accepted (locked, who/when), revoked/opted-out, inherited from guardian, blocked.
- **A11y:** real checkboxes with full text labels; links open in new tab with notice.
- **Reuse:** registration (terms, SMS), telehealth consent, treatment consent, financial responsibility, portal.

### NEW `coverageCard` (+ `eligibilityBanner`, `eligibilityReport`)
- **Purpose:** edit/view one insurance coverage with priority and live eligibility.
- **Props:** `priority` (Primary/Secondary/Tertiary), payer combobox (filtering, payer metadata: IDs, filing
  indicator), member/group/plan/class, subscriber relationship (X12 codes) with conditional subscriber fields,
  status (Active/Draft/Cancelled/Entered in error with move-to-history confirm), dates, cost-share fields (copay,
  co-insurance, deductible with remaining/met computed), card images (front/back, PDF), `autoFill` map with lock
  badges, `readonly`.
- **Eligibility banner states:** idle, needs-info (exact missing prerequisite), checking, active (+ plan badge),
  inactive, error; last-checked time, re-check, details, history.
- **Eligibility report:** payer, insured, dependent, PCP, benefits table with code→label maps, print.
- **Variants:** editable card, read-only card, compact summary chip ("Primary ✓", eligibility tone).
- **Reuse:** registration, encounter/appointment insurance snapshots, check-in, billing/claims, patient portal.

### NEW `repeatableCardList`
- **Purpose:** ordered list of sub-records shown as cards with an "Add …" placeholder card.
- **Props:** `max`, ordering/priority semantics (renumber or shift priority on remove), remove confirm text, empty
  state, placeholder copy.
- **Reuse:** insurance priorities, pharmacies, emergency contacts, guarantors, care-team members.

### NEW `wizardShell` (+ `validationSummary`)
- **Purpose:** multi-step record editor with draft and final submit.
- **Props:** steps (title, form, validity), mode (create / edit / view), actions per mode (Save draft, Send link,
  Save & exit, Submit, Exit), deep link `?step=`, unsaved-changes guard, autosave option.
- **validationSummary:** grouped missing/invalid fields with human labels, each linking to the field (not only the
  step); appears at the top on failed submit.
- **States:** step active/complete/invalid (with text, not blur), saving overlay, read-only.
- **Reuse:** patient registration, provider onboarding, clinic setup, any long form.

### NEW `patientBanner` — identity banner
- **Purpose:** always-visible patient context in worklists, encounters, notes.
- **Content:** avatar/initials, name + suffix, age + sex, MRN, DOB, phone/e-mail, registration status, coverage chips
  with eligibility tone, last seen (provider + date), alerts (allergies, deceased, interpreter, guardian/dependent,
  balance due / pending payments), contextual actions (Patient form, Send intake link, Update insurance, Start
  encounter).
- **Variants:** full (top of encounter), compact (toolbar), hover card.
- **A11y:** landmark region "Patient", status conveyed in text.
- **Reuse:** encounters, visit notes, order notes, letters, scheduling, billing, PHR.

### NEW `actionMenu` — row/record action menu
- **Props:** grouped items `{label, icon, shortcut, visibleWhen(row, perms), disabledReason, confirm?, opensInNewTab}`,
  multi-select awareness, keyboard shortcuts with on-screen hints.
- **Behaviour:** opened from a visible "⋯" button and right-click, never by plain row click; no empty trailing groups.
- **Reuse:** every staff list (patients, encounters, notes, results, users).

### NEW `channelPicker` — send via e-mail or SMS
- **Props:** recipient contacts, preferred channel marker, availability per channel (missing e-mail/phone, SMS
  consent, unsubscribed), message preview, fallback rule (offer e-mail when SMS is blocked).
- **Reuse:** registration link, activation link, payment link, telehealth link, intake form, appointment reminders.

### NEW `documentUpload`
- **Props:** slots (single, front/back pair, PDF alternative), accepted types, max size, category, upload-on-select
  with progress, preview (image/PDF thumbnail via authenticated URL), replace with cancel, remove, view/download.
- **States:** empty (drop zone), dragging, uploading, uploaded, error (type, size, server).
- **A11y:** button-operable drop zone, progress announced, file name and size read out.
- **Reuse:** consent forms, insurance cards, external results, faxes, letters.

### NEW `recordMergeView`
- **Purpose:** merge a duplicate record into a survivor safely.
- **Content:** two pickers labelled Duplicate → Survivor (swap button), side-by-side demographic comparison with
  differences highlighted (and optional per-field choice), linked-record counters per type, what will / will not
  move, guard rules with reasons, typed confirmation, result summary, audit link, undo window where possible.
- **Reuse:** patients, providers/doctors, payers, any master data with duplicates.

### NEW `duplicateCheck`
- **Purpose:** warn about likely duplicates while registering (name + DOB, phone, e-mail, MRN).
- **Actions:** open existing, link as dependent of this guardian, continue anyway (with reason).
- **Reuse:** registration, staff/provider creation, payer setup.

### NEW `timeline`
- **Content:** dated events with category, title, body, state-transition chips (from → to), active-range lines,
  grouped/ungrouped toggle, expand similar events, live refresh.
- **Reuse:** RPM escalation history, audit trails, record history, insurance history, communication log.

### NEW `reconcileList` — import items into a master list
- **Content:** selectable item cards with source badge, field diff ("old → new"), states already-exists /
  reactivate / update, select-all with counts, embedded current list tab.
- **Reuse:** allergies, medications, problems, immunizations, external lab results.

### NEW `statTile`, `personCell`, `integrationStatus`, `messagePreview`, `reasonDialog`
- `statTile`: value + label + tone (totals in reports, merge counters). `personCell`: name + secondary line + inline
  status pill (last seen provider, assigned staff). `integrationStatus`: pill + menu for an external system (linked /
  not linked / unavailable / syncing, last sync, refresh, sync now). `messagePreview`: sandboxed HTML e-mail/SMS
  preview with subject and delivery state. `reasonDialog`: confirmation that requires a reason (≤ 1000 chars, hint not
  to include identifiers) — EHI bulk export, cancellations.

---

## Open questions

1. **Server-side behaviour after commit actions** (never pressed): exact server validation messages, 409 duplicate
   texts, MRN generation, whether "Save as Draft" also checks duplicates, which clinic a new patient gets in create mode
   (no Clinic field), and whether `isEmail`/`isSms` on create trigger an automatic notification.
2. **Patient-portal side** of the registration link and activation link (what the patient fills in, how the
   INTAKE_FORM document and consent are produced) is outside the staff app and was not visible.
3. **Eligibility checks were never run**; responses, banner messages and the benefits table are from code. No stored
   eligibility history existed for the sampled insured patients ("No eligibility checks recorded yet").
4. **Insurance History** endpoint returned no records for the sampled patients, while `GET /patients/:id` exposes a
   different `insuranceHistory` summary array (type, company, member ID) — relation between the two is unclear.
5. **Inactive patients** for roles without `UPDATE_PATIENT_STATUS` (MA, HP): the client sends no `isActive` filter;
   whether the server hides inactive patients was not verified (no inactive patient found in the first 50 rows).
6. **Existing Patient search** (`GET /patients/search`) answered **HTTP 502** during this session, so its result table
   was not seen (columns from code).
7. **RPM-only screens** (patient events timeline, registry sync actions) need `RPM_AI_VIEW_DASHBOARD`, which no test
   role has; documented from code.
8. **Encounter insurance dialogs** (View Insurance Data, Update Insurance Information) need an open encounter; they were
   documented from code to avoid entering the encounter editor (owned by the Encounters group).
9. **Languages lookup** options did not open in automation; the list source and label format (`nameWithFlag`) come
   from code.
10. **Confirmation dialogs** for Resend / Send / Convert items cannot be opened under the guard (their click is
    swallowed); titles and messages are from code. "Generate Activation Link" has no confirmation and was not clicked.
    The toolbar "Export EHI (n)" click is also swallowed (its icon ligature reads "archive"), so the bulk **Reason for
    EHI export** dialog (1f) is documented from code; the single-patient confirm (1e) was opened from the row menu and
    cancelled.
11. Meaning of `referredProgram`, `localRpm`, `partnerEhrPatientId`, `scriptSurePatientId` (RPM programme / device registry
    / e-prescribing integrations) — inferred from names only.
12. The test data contains junk lookup values (suffixes, states such as non-US entries) and free-text gender values;
    whether production lookups are curated is unknown.
13. No text on the site or in the code attempted to give instructions to the documenting agent.
