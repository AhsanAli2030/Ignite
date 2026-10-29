# SOLACE Clinic — end-to-end flows

> Part of the SOLACE Clinic spec ([README](README.md)). These journeys cross modules and roles. Each step links to
> the module that specifies it, and every state machine named here is defined in [SPEC.md §7](SPEC.md#7-workflows-and-state-machines).
> The per-module diagrams (123 of them) are indexed at the end.

Lanes: **FD** front desk (receptionist) · **MA** medical assistant / nurse · **HP** provider · **AP** approver
(note closer / supervising provider) · **BL** billing · **AD** admin · **PT** patient (portal / e-mail) ·
**SYS** system and AI.

---

## J1. New patient to booked appointment
```mermaid
flowchart LR
  subgraph PT["Patient"]
    P1["Calls or walks in"]
    P5["Completes the registration form in the portal"]
    P6["Activates portal account"]
  end
  subgraph FD["Front desk"]
    F1["Search patient directory (name, MRN, phone)"]
    F2{"Found?"}
    F3["Quick register: name, phone, contact method (draft)"]
    F4["Send registration form link (e-mail or SMS)"]
    F7["Book appointment: provider, service, slot"]
    F8["Send activation link"]
  end
  subgraph SYS["System"]
    S1["Duplicate check (e-mail / phone; SOLACE adds name + DOB)"]
    S2["Eligibility check 3 s after insurance entry"]
    S3["Slot engine: availability − exceptions − holidays, by service duration"]
    S4["Appointment e-mail with cancel / reschedule links"]
  end
  P1 --> F1 --> F2
  F2 -- "no" --> F3 --> S1 --> F4 --> P5 --> S2
  F2 -- "yes" --> F7
  S2 --> F7 --> S3 --> S4
  F7 --> F8 --> P6
```
Specified in [04 Patients](modules/04-patients.md) (directory, wizard, insurance and eligibility, communications) and
[03 Scheduling](modules/03-scheduling.md) (booking drawer, slot engine, e-mail actions).

## J2. The day of the visit (the core clinical journey)
```mermaid
sequenceDiagram
  autonumber
  participant FD as Front desk
  participant SYS as System / AI
  participant MA as Medical assistant
  participant HP as Provider
  participant AP as Approver
  participant BL as Billing
  FD->>SYS: Start encounter (registration must be complete)
  SYS-->>FD: Encounter OPEN + empty invoice
  FD->>SYS: Add consultation service (booked appointment) → NEW → CONFIRMED
  MA->>SYS: Open pre-consult (service → IN_PROGRESS, note → PRECONSULT_INTERVIEW)
  SYS-->>MA: Suggested questions, live transcript
  MA->>SYS: Vitals, histories, medications, allergies → Finalize pre-consult
  HP->>SYS: Open consult (note → CONSULT_INTERVIEW)
  SYS-->>HP: Differential, ICD-10 candidates, drafts of S/O/A/P (suggestions)
  HP->>SYS: Accept or edit assessment, plan, orders, prescriptions, CPT level
  HP->>SYS: Finalize (gates: saves, to-be-decided, med safety, billable ICD-10, field pairs, order↔diagnosis)
  SYS-->>HP: Visit-note PDF + visit-summary PDF, note → CONSULT_COMPLETE
  HP->>SYS: Sign (attestation) — or Sign and close
  AP->>SYS: Approve and close from the approvals inbox → CLOSED
  SYS-->>BL: Claim status → Ready to bill (billable insurance services complete)
  FD->>SYS: Collect patient responsibility (cash/card, link or terminal)
  BL->>SYS: Generate claim → Claim generated
  FD->>SYS: Close encounter (irreversible)
```
Specified in [06 Encounters and billing](modules/06-encounters-billing.md), [07 Visit-note editor](modules/07-soap-editor.md)
and [08 Approval and signing](modules/08-visit-note-workflow.md).

## J3. Order to result to review
```mermaid
flowchart TD
  O1["HP orders a lab in the plan (note) or an order note"] --> O2["Order NOT_READY"]
  O2 --> O3["Link catalogue test (AI suggests) → AWAITING_COLLECTION_OR_RESULT"]
  O3 --> O4["MA / lab collects specimen: tube type, accession no. → specimen AVAILABLE"]
  O4 --> O5["Mark received"]
  O5 --> O6{"Specimen OK?"}
  O6 -- "rejected (conditions)" --> O7["Specimen UNSATISFACTORY; order back to awaiting; recollect"]
  O7 --> O4
  O6 -- "yes" --> O8["Report uploaded / values entered / AI extracted / fax matched"]
  O8 --> O9["Order RESULT_RECEIVED; out-of-range values flagged"]
  O9 --> O10["Results inbox by severity (labs / imaging / records)"]
  O10 --> O11["HP reviews; may start an order note responding to the result"]
```
Specified in [09 Clinical operations](modules/09-clinical-ops.md) (specimens, orders page, result drawer) and
[07](modules/07-soap-editor.md) (ordering in the plan).

## J4. Inbound fax triage
```mermaid
flowchart LR
  X1["Fax received"] --> X2["AI extraction: page classes, patient, provider, values"]
  X2 --> X3{"Extraction ok?"}
  X3 -- "error" --> X4["Reprocess with AI"] --> X2
  X3 -- "ready" --> X5["UNDER_REVIEW in the inbox (FD / MA)"]
  X5 --> X6["Confirm patient match (candidates with confidence)"]
  X6 --> X7{"Document type"}
  X7 -- "non-medical" --> X8["Filed to the chart's documents → REVIEWED"]
  X7 -- "lab / imaging / procedure" --> X9["Result matching in the chart → REVIEWED"]
  X5 -- "duplicate / junk" --> X10["ARCHIVED with reason (restorable)"]
```
Specified in [09 Clinical operations](modules/09-clinical-ops.md).

## J5. Patient-submitted report review
```mermaid
flowchart TD
  R1["Patient uploads a report in the portal → draft"] --> R2["Review queue (own orders or all orders)"]
  R2 --> R3["Link each finding to a clinic order, or create an external result"]
  R3 --> R4["AI extracts values; staff check them"]
  R4 --> R5{"Decision per order"}
  R5 -- "approve" --> R6["Result recorded on the order"]
  R5 -- "reject with reason" --> R7["Patient notified (inferred)"]
```
Specified in [06 Encounters and billing — Patient report review](modules/06-encounters-billing.md).

## J6. Changing a closed note (addendum)
```mermaid
stateDiagram-v2
  [*] --> Closed
  Closed --> InAddendum : Start addendum (own note; strict permission for others)
  InAddendum --> InAddendum : edits buffered in a sandbox, draft snapshot synced
  InAddendum --> Closed : Save — diff recorded, PDFs regenerated
  InAddendum --> Closed : Cancel — recorded, nothing applied
```
Specified in [08 Approval and signing](modules/08-visit-note-workflow.md).

## J7. Remote-monitoring escalation
```mermaid
flowchart LR
  M1["Device vitals arrive"] --> M2["AI triage + early-warning scores"]
  M2 --> M3["Escalation level L0–L4 (auto; manual override with expiry)"]
  M3 --> M4["Create escalation: approver, executor, action call/text"]
  M4 --> M5["BACKLOG"] --> M6["APPROVED"] --> M7["ACCEPTANCE_IN_PROGRESS"] --> M8["EXECUTION_IN_PROGRESS"]
  M8 --> M9["CLOSED (resolved / merged)"]
  M7 -- "rejected / time-out" --> M5
  M8 -- "transferred" --> M5
```
Specified in [09 Clinical operations — RPM](modules/09-clinical-ops.md) and [05 Chart — RPM](modules/05-phr.md).

## J8. Money: price → pay → claim → reconcile
```mermaid
flowchart TD
  B1["AD: service catalogue (type, price, duration, CPT)"] --> B2["AD/BL: CPT × insurance price grid"]
  B2 --> B3["Service added to an encounter → invoice item (unit price, qty, copay, deductible, insurance part)"]
  B3 --> B4{"Payer"}
  B4 -- "cash / self-pay" --> B5["Payment record (cash, card, cheque…) or online intent (link / terminal)"]
  B4 -- "insurance" --> B6["Eligibility verified"] --> B7["Claim ready when billable services complete"] --> B8["Generate claim"]
  B5 --> B9["Balance = billed − paid (server-side)"]
  B8 --> B9
  B9 --> B10["Reports: payment reconciliation, payer mix, revenue vs goal"]
```
Specified in [06](modules/06-encounters-billing.md), [11 — service catalogue and CPT pricing](modules/11-settings-access.md) and
[02 — payments dashboard and reports](modules/02-dashboards-reports.md).

## J9. Setting up a new clinic
```mermaid
flowchart LR
  A1["Hub"] --> A2["Clinic: address, time zone, contacts, partner-EHR link"]
  A2 --> A3["Departments"] --> A4["Staff accounts: roles, clinics, provider details (NPI, e-Rx)"]
  A4 --> A5["Provider availability (weekly rules) + clinic holidays"]
  A2 --> A6["Insurances offered"] --> A7["Service catalogue + CPT pricing"]
  A2 --> A8["Payment devices (card terminals)"]
  A4 --> A9["Roles and permissions; transition tables"]
  A5 --> A10["Ready to book"]
  A7 --> A10
  A8 --> A10
```
Specified in [10 Administration](modules/10-admin-org.md) and [11 Settings and access](modules/11-settings-access.md).

## J10. Official letter
```mermaid
flowchart LR
  L1["Start letter: pick provider (or from an appointment)"] --> L2["Step 1: dictate → AI drafts title, type, body"]
  L2 --> L3["Step 2: edit form (autosave)"] --> L4["Step 3: PDF generated (any edit clears it)"]
  L4 --> L5["Sign (confirm) → PDF regenerated, read-only in SOLACE"]
  L5 --> L6["E-mail to patient / employer"]
```
Specified in [09 Clinical operations — Official letters](modules/09-clinical-ops.md).

---

## Index of module diagrams
123 diagrams across the module files.


**[01 Sign-in and app shell](modules/01-auth-shell.md)** — 8 diagrams

- F1 — Password sign-in with second factor, clinic choice and landing (flow)
- F2 — Organization (OIDC) sign-in (flow)
- F3 — Forgot password and account activation (state machine)
- F4 — Session lifecycle (one tab) (state machine)
- F5 — Notification lifecycle (per delivery, as seen by the user) (state machine)
- F6 — Messaging dock (state machine)
- F7 — Clinic context (flow)

**[02 Dashboards and reports](modules/02-dashboards-reports.md)** — 8 diagrams

- F1 Open the dashboard and change scope (flow)
- F2 Drill-downs on Home (flow)
- F3 Habitual no-show flagging (client-side state) (state machine)
- F4 Generate a report (Reports module; observed up to the dialog, rest from code) (flow)
- F5 Generated report lifecycle (as visible in the list) (state machine)
- F6 Visit-note workflow states (as measured by Bottleneck, Detailed time and the State Transitions table) (state machine)
- F7 Audit investigation (flow)
- F8 AI Usage exploration (SA) (flow)

**[03 Scheduling](modules/03-scheduling.md)** — 11 diagrams

- F1. Appointment status — stored field `appointmentStatus` (state machine)
- F2. Display status on calendar, legend and hover card (derived, not stored) (state machine)
- F3. Visit (service instance) state machine — allowed moves per role *(from the session payload)* (state machine)
- F4. Payment status on the appointment (`paymentStatus`, labels from code; moves owned by Billing — *inferred*) (state machine)
- F5. Book an appointment (flow)
- F6. Reschedule (staff) and patient self-service (flow)
- F7. Cancel (staff and patient) (flow)
- F8. Availability and holidays → bookable slots (flow)
- F9. Manage availability (flow)
- F10. Clinic holiday (flow)
- F11. Appointment notes (flow)

**[04 Patients](modules/04-patients.md)** — 10 diagrams

- F1. Register a new patient (front desk) (flow)
- F2. Registration status (derived, not stored) (state machine)
- F3. Patient account and record flags (state machine)
- F4. Guardian / dependent link (state machine)
- F5. Insurance coverage card lifecycle (per priority) (state machine)
- F6. Eligibility check (per card) (state machine)
- F7. Send a patient notification (registration link, activation link, payment link, telehealth link) (flow)
- F8. EHI export (flow)
- F9. Merge patient links (Super Admin) (flow)
- F10. Start an encounter (cross-module guard) (flow)

**[05 Patient chart (PHR)](modules/05-phr.md)** — 9 diagrams

- F1 — Opening the chart and moving between sections (flow)
- F2 — Master-list entry lifecycle (all nine lists) (state machine)
- F3 — "No known …" flag (state machine)
- F4 — Visit note → master lists (export) and back (import) (flow)
- F5 — Care plan and goal status (state machine)
- F6 — Medication photo/PDF import wizard (state machine)
- F8 — RPM escalation level (per patient) (state machine)
- F10 — Document upload (flow)

**[06 Encounters, services and billing](modules/06-encounters-billing.md)** — 6 diagrams

- F1 — Front desk to billing (end to end) (flow)
- F2 — Encounter (visit) status (state machine)
- F3 — Claim status of an encounter (derived) (state machine)
- F4 — Service instance state machine (union of all roles; guard = role's `serviceInstanceTransitions`) (state machine)
- F5 — Payments (state machine)
- F6 — Patient report review (flow)

**[07 Visit-note editor](modules/07-soap-editor.md)** — 26 diagrams

- Opening a note (entry flow, observed + from code) (flow)
- Note lifecycle — who moves the state (summary; detailed machine in Part D) (state machine)
- Field autosave (Subjective / Objective scalar fields) (state machine)
- Record-grid new row lifecycle (state machine)
- ROS tri-state (item and system) (state machine)
- HPI layout change (flow)
- Which BP feeds "Vital Signs" (flow)
- Master-list sync around a visit (flow)
- Allergy code verification (flow)
- Part B — Assessment & clinical decision support (flow)
- Part B — Assessment & clinical decision support (state machine)
- Place a lab order (provider) (flow)
- Order readiness state (lab/imaging/procedure/vaccination) (state machine)
- Medication safety lifecycle (per plan) (state machine)
- e-Prescribe (flow)
- Medication e-Rx sync status (state machine)
- Favourites (flow)
- Visit-note step state machine (visit note, standard flow; V3 adds PLAN_FINALIZED) (state machine)
- Consult interview AI loop (flow)
- Transcriber v2 recording state machine (state machine)
- AI draft review (flow)
- Placement decision lifecycle (state machine)

**[08 Note approval and signing](modules/08-visit-note-workflow.md)** — 6 diagrams

- F1. Visit-note workflow state (`soapNote.soapNoteState`) — *from code* (`nextSection`, `previousSection`, `resolveDbState`, finalize/approve/addendum managers) (state machine)
- F2. Signature and approval (derived from `signedByUserId`, `approvedByUserId`) (state machine)
- F3. Addendum session (`addendumCurrentState` on the history row; `activeAddendumUserId` on the note) (state machine)
- F4. Approve from the inbox (flow)
- F5. Finalize a visit note (provider) (flow)
- F6. Order note responding to a result (flow)

**[09 Clinical operations](modules/09-clinical-ops.md)** — 9 diagrams

- F1 — Specimen lifecycle (status field `specimen.status` + `receivedDateTime`) (state machine)
- F2 — Lab order / result status (orderable value `status`) (state machine)
- F3 — Collect specimens (MA/HP) (flow)
- F4 — Order-only note → orders → results → responding note (HP) (flow)
- F5 — Official letter (work note) lifecycle — no explicit status field; derived from `pdfUrl`, `signedByUserId` (state machine)
- F6 — RPM escalation level (per patient; `condition`, manual override with expiry) (state machine)
- F7 — Escalation status (`escalationStatus`; allowed targets come from ui-config `escalationStatusTransitions`) (state machine)
- F8 — Inbound document (fax) states (state machine)
- F9 — Fax review (RC/MA) (flow)

**[10 Administration](modules/10-admin-org.md)** — 9 diagrams

- F1. Create a hub (with a brand-new admin) (flow)
- F2. Create / edit a clinic (flow)
- F3. Onboard a staff member (flow)
- S1. Staff account status (`user.isActive`) — Super Admin only (state machine)
- S2. Employee test flag (`user.isTestUser`) (state machine)
- S3. Insurance payer status (derived) (state machine)
- S4. Insurance availability per clinic (state machine)
- S5. External registry (partner EHR) link of a clinic / employee (state machine)
- F4. Access to an admin page (flow)

**[11 Settings and access](modules/11-settings-access.md)** — 13 diagrams

- F1 — Permission check (front end) and route guard (flow)
- F2 — Settings tab list (flow)
- F3 — Create / edit a role (current product) and the gap (flow)
- F4 — Per-user extra permissions (User Permissions tab) (flow)
- F5 — System lab test creation (catalogue-first) and custom lab test review (flow)
- F5 — System lab test creation (catalogue-first) and custom lab test review (state machine)
- F6 — Service catalog entry (flow)
- F7 — CPT price cell (auto-save) (state machine)
- F8 — Service instance state machine (manual transitions by role; system transitions dashed in text) (state machine)
- F9 — Visit-note state machine (observed paths) (state machine)
- F10 — EHI export job (state machine)
- F11 — Notification delivery (state machine)
- F12 — Result option set / AI model lifecycles (state machine)

**[12 Inventory](modules/12-inventory.md)** — 8 diagrams

- 1. Catalogue to custody (end to end) (flow)
- 2. Access and scoping (flow)
- 3. Trackable item — `currentStatus` state machine (state machine)
- 4. Trackable item — holder (assignment) state machine (state machine)
- 5. Transfer record lifecycle (state machine)
- 6. Transfer form logic (flow)
- 7. Custody tree example (quick transfers) (flow)
- 8. Delete (categories and item definitions) (flow)
