# SOLACE Clinic — product specification

**Status:** v1 specification, written before any manifest or code. **Scope:** a reference clinic platform's full
staff product, rebuilt with a new UI/UX. The patient portal is phase 2 (§15).

**Sources:**
- The 12 module files in [modules/](modules/), about 535 screens, dialogs, drawers and menus, each documented with
  fields, columns, actions, states, API calls and rules;
- the role and permission catalogue in [access.md](access.md);
- the data model in [data-model.md](data-model.md);
- the journeys in [flows.md](flows.md);
- the element plan in [elements.md](elements.md);
- the redesign in [redesign.md](redesign.md).

All of it comes from a look-only exploration of the reference app on 28 Oct 2026 (§17).

SOLACE Clinic is a **multi-clinic, AI-assisted outpatient platform**. It combines practice management (scheduling,
registration, encounters, billing) with an electronic health record (the chart, visit notes, orders and results).
Four groups of staff use it:

- **The front desk** books and reschedules appointments and registers patients with insurance and consent. It
  checks patients in by starting an encounter, adds services, collects payments and sends portal links.
- **The clinical team** works the visit:
  - medical assistants run the pre-consult (interview, vitals, histories), collect specimens and keep master lists;
  - providers run the consult, code diagnoses and visits, order tests and prescriptions, finalize and sign the note.
- **Approvers and billing** close the loop: note closers approve signed notes, billing staff price services, check
  eligibility and generate claims, and providers review results and patient-submitted reports.
- **Administrators** run the organisation:
  - hubs, clinics, departments, staff, consultants and insurers;
  - the clinical catalogues (labs, imaging, procedures, vaccines, results, CPT, diagnosis keywords);
  - roles and permissions, workflow transitions, AI models, integrations and audit.

Patients reach SOLACE through a separate portal (registration form, account activation, payment links,
appointment e-mails, reports they upload). The staff product sees those actions; the portal itself is phase 2.

The product is built on seven principles:

1. **One patient, one record, one place.** Identity, chart, visits, orders, documents, billing and messages hang
   off one patient and open in one workspace. Master lists are the curated truth; visit notes feed them through an
   explicit, de-duplicating export.
2. **Every status follows a table.** Appointments, encounters, services, visit notes, orders, specimens, documents,
   escalations, payments and inventory each have one transition table, which states:
   - who may move a record from which state to which, and under which guard;
   - which side effects run.

   The UI offers exactly the allowed moves. Every move records who, when and why.
3. **A clinician signs, the machine suggests.** AI transcribes, drafts, codes, links and checks. Nothing it
   produces becomes part of the record until a person accepts it. Every accepted suggestion keeps its provenance.
4. **The clinic is explicit.** Every record belongs to a clinic, every request carries the clinic, and every time is
   shown in the clinic's time zone. Seeing several clinics is a permission, never an accident.
5. **The server is the boundary.** Every permission the UI checks, the API checks too. The UI hides what the API
   would refuse and explains what it hides.
6. **Closed means closed.** A finalized, signed and approved note changes only through an addendum, which records a
   field-level diff. Signed letters, generated claims and completed payments are equally final.
7. **Everything is auditable and exportable.** Every write is an audit trace (actor, clinic, before and after). A
   patient's or the whole tenant's electronic health information can be exported on request (EHI export).

---

## 1. Personas and roles
| Persona | Role template(s) | Lands on (SOLACE) | Main jobs | Reference landing |
|---|---|---|---|---|
| Front-desk coordinator | Receptionist | Today: front desk | Book, register, check in (start encounter), collect payment, send links, triage faxes | Encounters |
| Medical assistant / nurse | Medical assistant (`NURSE_RN`) | Today: rooming | Pre-consult interview and vitals, specimens, master lists, care plans, external results | Services |
| Provider | Healthcare provider; Supervising provider | Today: my day | Consult, assessment, plan, orders, e-prescribing, finalize and sign, review results and reports, addendums | Services |
| Note closer | Note closer | Approvals inbox | Approve and close signed notes (own or all providers) | Visit-note approval |
| Lab technician | Lab technician | Specimens | Collect, receive, reject and recollect specimens; enter results | First allowed menu |
| Billing admin | Billing admin | Billing | CPT pricing, payments, claims, payment and lead-source reports | First allowed menu |
| Clinic / hub admin | Clinic admin; Hub admin | Insights | Staff, clinics, departments, catalogues, availability, holidays, reports | First allowed menu |
| Remote-monitoring nurse | RPM user (with nurse or provider) | Monitoring board | Triage scores, escalation levels, escalations, assignments | RPM dashboard |
| Inventory staff | Inventory admin; Inventory manager | Inventory | Catalogue, stock, custody transfers | (no menu entry) |
| Auditor | Auditor (read-only) | Insights › Audit | Read everything allowed, change nothing | First allowed menu |
| Super admin | Super admin | Insights | Everything; tenant configuration | Dashboard |
| Patient | Patient (portal only) | Portal (phase 2) | Complete registration, activate account, pay, cancel or reschedule by e-mail link, upload reports | Patient portal |

The full role list (19 roles in the reference, 16 SOLACE templates), the per-role navigation and the role ×
permission matrices are in [access.md](access.md).

## 2. Glossary
| Term | Meaning |
|---|---|
| Hub | A group of clinics (a region or network) with its own administrators |
| Clinic | A tenant location: address, time zone, staff, schedules, services, payment devices. Every record is scoped to one |
| Provider | A clinician who can be booked and sign notes (the reference API calls them "doctors") |
| Availability | A provider's recurring weekly bookable windows, with a date range and unavailability exceptions |
| Clinic holiday | A date or time range when the clinic is closed. It soft-blocks slots |
| Appointment | A booked time with a provider for a consultation service. It stores New, No-show or Cancelled; "Checked-in" is shown once a visit exists |
| Waiting list | Appointments requested without a slot, to be placed later |
| Encounter (visit) | One patient's visit to one clinic on one day. It contains services, an invoice, payments and a claim status |
| Service instance | One billable line in an encounter: a consultation (owns the appointment and the visit note), lab, imaging, procedure, vaccination or other. It has its own status |
| Pre-consult | The medical assistant's part of a visit: interview, vitals, histories, medications, allergies |
| Consult | The provider's part: interview, assessment, plan, orders, coding |
| Visit note (SOAP note) | The clinical note of a consultation: Subjective, Objective, Assessment, Plan. It moves through 12 states |
| Order note | An order-only note: tests ordered without a consult, optionally responding to results |
| Finalize | Lock a note's content after the safety gates pass. It generates the visit-note PDF and the patient's visit-summary PDF |
| Sign / approve / close | Sign: the note's provider attests. Approve and close: an approver closes it. A closed note changes only by addendum |
| Addendum | A recorded change to a closed note, made in a sandbox and saved with a field-level diff, or cancelled |
| Master lists | The patient's curated lists: ICD-10 problems, allergies, medications, past medical, surgical, family and social history, vaccinations, screenings |
| PHR | The patient chart (personal health record): banner, vitals dashboard, master lists, orders and results, documents, care plans, directives, activity |
| Orderable / resultable | A catalogue test (lab, imaging, procedure, vaccination) and the values it reports (with units and normal and warning ranges) |
| Orderable value | One ordered test on one note, carrying its result status and readings |
| Specimen | A physical sample (tube type, accession number) that holds one or more lab tests |
| Official letter / work note | A patient letter (work or school excuse, clearance…) composed with AI, rendered to PDF, signed and e-mailed |
| Patient report review | Reports a patient uploads from the portal, linked to orders (or created as external results), checked and approved |
| Inbound document | A received fax or document. AI classifies it, matches it to a patient, extracts values, then staff review it, file it to the chart or archive it |
| RPM / CCM | Remote patient monitoring / chronic care management: device vitals, triage and early-warning scores, escalation levels L1–L4, escalations to staff |
| Eligibility | A clearing-house check of a patient's insurance coverage and benefits |
| Claim | The insurance bill of an encounter, generated when billable insurance services are complete |
| Payment record / intent | A manual payment (cash, card, cheque…) on a service line / an online payment by link or card terminal |
| CPT / ICD-10 / RxNorm / CVX / LOINC | Billing procedure codes / diagnosis codes / drug codes / vaccine codes / lab codes |
| E/M | Evaluation-and-management CPT level of a visit, by complexity or time (sick visit) or by age (well visit) |
| EHI export | Export of a patient's (or every patient's) electronic health information |
| Role / permission | A named bundle of permissions / one capability key, e.g. `APPOINTMENT_CREATE`. A *strict* permission ignores the super-admin bypass |

## 3. Module map
| # | Module | What it covers | Main roles | Screens* | Spec |
|---|---|---|---|---|---|
| 01 | Sign-in and app shell | Login (email or phone, MFA code, organisation SSO), password reset and activation, clinic selection and switcher, navigation per role, notification centre, messaging dock, preferences, session and version handling, global UI patterns | All | 46 | [01](modules/01-auth-shell.md) |
| 02 | Dashboards and reports | Operations dashboard (goal, wait and step times, no-shows, new patients, signing bottleneck, provider times), payments, appointment time analysis, AI usage and cost, reports (CDS, appointment status, lead source, payment reconciliation), state-transition statistics, audit logs | SA, CA, Bill, RC, MA | 50 | [02](modules/02-dashboards-reports.md) |
| 03 | Scheduling | Appointments calendar and list (day/week/month by provider), booking drawer and slot engine, reschedule, cancel, notes, waiting list, availability, clinic holidays, e-mail action pages | RC, MA, HP, SA | 35 | [03](modules/03-scheduling.md) |
| 04 | Patients | Directory, 5-step registration wizard, insurance cards with eligibility, pharmacy, consent, referral sources, guardians, communications, status changes, billing report, EHI export, merge | RC, SA, MA, HP | 46 | [04](modules/04-patients.md) |
| 05 | Patient chart (PHR) | Banner, vitals dashboard and trends, 9 master lists, care plans and goals, directives, orders and results, specimens, documents, activity, RPM vitals, export to and from visit notes | HP, MA, RC (read) | 20 + dialogs | [05](modules/05-phr.md) |
| 06 | Encounters, services and billing | Encounters list and dialog, services work queue with every status action, service dialog, payments (manual, online, card terminals), invoices, claims and eligibility, CPT selection rules, patient report review | RC, MA, HP, Bill | 44 | [06](modules/06-encounters-billing.md) |
| 07 | Visit-note editor | The pre-consult and consult editor: shell, interview, Subjective/Objective, ROS, vitals, assessment with AI differential and ICD-10 verification, plan, orders, e-prescribing, medication safety, favourites, CPT, transcription, AI drafting, citations | HP, MA | 144 | [07](modules/07-soap-editor.md) |
| 08 | Note approval and signing | Finalize gates, sign, re-sign, sign and close, approval inbox, completed notes, addendums with diff history, manual notes, order-only notes, state-transition history | HP, Note closer, SA | 31 | [08](modules/08-visit-note-workflow.md) |
| 09 | Clinical operations | Specimens, order notes and the orders/results page, official letters and the letter composer, RPM dashboard and escalations, inbound fax review, top-bar results inboxes, worklist shell | MA, HP, RC, Lab, RPM | 23 + dialogs | [09](modules/09-clinical-ops.md) |
| 10 | Administration | Hubs, clinics, insurances, consultants, staff and user accounts, departments, states, cities, payment devices, occupation and industry lookups, generic record, import and search dialogs | SA, CA, HA | 44 | [10](modules/10-admin-org.md) |
| 11 | Settings and access | Roles, permissions, permission matrix, user permissions, settings shell (27 tabs): lab, imaging, procedure and vaccine catalogues, results and option sets, CPT codes, diagnosis keywords, external providers, transitions, system health, fax testing, AI models and analysis, EHI export, notification deliveries; service catalogue; CPT pricing | SA | 33 | [11](modules/11-settings-access.md) |
| 12 | Inventory | Categories, item definitions, trackable stock, custody transfers and their tree, user holdings, overview; plus leftover screens | InvA, InvM | 19 | [12](modules/12-inventory.md) |

\* Rows in each module's screen inventory (pages, tabs, dialogs, drawers, menus).

## 4. Information architecture
SOLACE regroups the reference app's screens into nine sidebar areas:
- Today (a role home);
- Inbox (one triage inbox for notifications, faxes, results, documents, approvals, escalations and messages);
- Schedule, Patients (opening a patient goes to the Patient Workspace), Visits, Clinical, Billing, Insights, Admin.

It adds a ⌘K command palette, global patient search, a "+ New" menu and a right context drawer (patient quick view,
AI co-pilot, chat). The reference app's top bar, mega-menu and five separate badge icons are replaced. The
area-by-area mapping, the role homes, the visual language and the wireframes are in [redesign.md](redesign.md).

## 5. Roles and access
- **Model.** Roles are bundles of permissions; users get one or more roles plus optional per-user extra permissions.
  A check passes if the user holds **any** of the listed keys. Super admin passes every non-strict check; strict
  keys bind everyone. Examples of strict keys:
  - remote-monitoring dashboard access;
  - starting an addendum on another provider's note;
  - the read-only auditor restriction;
  - "signing also closes the note".
- **Scoping.** Data is scoped by clinic. Some lists are additionally scoped to the user's own records (own notes,
  own addendums, own report orders) unless an "all" key is held.
- **Status changes** are permissioned per role and per transition (§7.3).
- **Catalogue.** The reference app has 218 permissions in 13 groups and 19 roles. The UI's permission matrix
  groups 89 of them by screen, with "needs" and "included in" relations.
- **SOLACE changes:** eight rules A1–A8 (server-side enforcement, described and grouped permissions, roles edited
  in the matrix, live refresh, transition tables, explicit clinic scope, consistent write checks, auditor mode).
  They are in [access.md §1](access.md#1-the-access-model-solace-keeps-and-what-it-fixes).

## 6. Data model
161 entities (144 entities and 17 link tables) and about 200 enums, in ten domains:
- identity and organisation;
- scheduling;
- patients, insurance and consent;
- chart and master lists;
- encounters, services and billing;
- clinical documentation;
- remote monitoring;
- inbox, notifications and messaging;
- inventory;
- settings, catalogues and AI.

Every entity, field, enum and relation is in [data-model.md](data-model.md), with one ER diagram per domain and 46
draft Prisma models in 10 schema files (validated with Prisma 7). Its "Model decisions" section lists what SOLACE
changes from the reference app.

The model rests on these conventions:
- uuid ids;
- created and updated timestamps and actors on every row;
- tenant scope by clinic (under a hub);
- UTC storage with clinic time-zone rendering;
- money in integer cents;
- coded concepts as (system, code, display);
- documents and generated PDFs as file records;
- versioned clinical documents (addendums with diffs).

---

## 7. Workflows and state machines
Every machine below is drawn in its module (linked); SOLACE keeps the states and makes the transitions explicit
(principle 2). "Who" lists the reference roles allowed; SOLACE moves these into the configurable transition tables.

### 7.1 Appointment — [03 §F1–F2](modules/03-scheduling.md)
- **Stored status:** `NEW` → `CANCELED` (staff, with a note; or the patient by e-mail link) | `NO_SHOW` (code only
  in the reference).
- **Shown status** is derived:
  - **Booked:** new, no visit;
  - **Checked-in:** a visit or service exists;
  - **No-show:** the day passed without a visit, or marked;
  - **Cancelled.**
- **Reschedule** keeps `NEW`, requires a reason, and is refused once the visit note is finalised.
- **SOLACE:** store the shown status explicitly: Waitlisted → Booked → Arrived (check-in) → In visit → Completed |
  No-show | Cancelled ([data-model.md](data-model.md)). "No-show" becomes an explicit action, with an automatic
  suggestion at day end. The check-in → encounter link stays.

### 7.2 Encounter (visit) — [06 §F2](modules/06-encounters-billing.md)
- `OPEN` (created by **Start encounter**) → `CLOSED` (irreversible, only when the claim status allows) |
  `CANCELLED` (enum only).
- An encounter can be hidden and unhidden only while it has no services, invoice items or payments.
- **Start encounter is refused until the patient's registration is complete:** the accuracy acknowledgement plus
  a consent document or signature ([04 §F2](modules/04-patients.md)).

### 7.3 Service instance — [06 §F4](modules/06-encounters-billing.md), [11 §F8](modules/11-settings-access.md)
`NEW` → `CONFIRMED` → `IN_PROGRESS` → `COMPLETE` → `CLOSED`, plus the side states below.

| Transition | Super admin | Receptionist | MA | Provider |
|---|---|---|---|---|
| NEW → CONFIRMED | ✓ | ✓ | ✓ | ✓ |
| NEW → DECLINED | ✓ | ✓ | – | ✓ |
| NEW → CANCEL | ✓ | ✓ | – | ✓ |
| NEW → ERROR | ✓ | ✓ | – | – |
| CONFIRMED → NEW | ✓ | ✓ | – | – |
| CONFIRMED → IN_PROGRESS | ✓ | ✓ | ✓ | ✓ |
| CONFIRMED → CLOSED | ✓ | – | ✓ | – |
| CONFIRMED → CANCEL / ERROR | ✓ | ✓ / ✓ | – | ✓ / – |
| IN_PROGRESS → COMPLETE | ✓ | ✓ | ✓ | ✓ |
| IN_PROGRESS → CLOSED / ERROR | ✓ | ✓ | – | – |
| IN_PROGRESS → CANCEL | ✓ | ✓ | ✓ | ✓ |
| COMPLETE → CLOSED | ✓ | ✓ | – | – |
| DECLINED → NEW | ✓ | ✓ | – | – |

**Rules:**
- A consultation is completed by signing its note, not by "Mark as complete".
- Cancel and error are hidden once the plan is finalized.
- **Convert to cash** turns a declined insurance service into a self-pay one.
- Opening the pre-consult or consult moves CONFIRMED → IN_PROGRESS on the server.

The reference app allows several "→ CLOSED" moves but never shows them. SOLACE shows every allowed move.

### 7.4 Visit note — [08 §F1](modules/08-visit-note-workflow.md), [07](modules/07-soap-editor.md)
The note has 12 states:
- `START`;
- the pre-consult: `PRECONSULT_INTERVIEW` → `PRECONSULT_EDIT` → `PRECONSULT_COMPLETE`, owned by the MA;
- the consult, owned by the provider:
  - `CONSULT_INTERVIEW` → [`CONSULT_MULTI_LLM_ASSESSMENT`] → `CONSULT_EDIT_SOAP` (the legacy `CONSULT_EDIT_SOA` leads
    here too);
  - → [`CONSULT_PLAN_FINALIZED`] → `CONSULT_COMPLETE`;
- `CLOSED`;
- `CANCELLED` (the service or appointment was cancelled).

**Finalize** runs gates in order:
1. pending saves;
2. "to be decided" problems;
3. medication safety;
4. billable ICD-10 codes;
5. required field pairs;
6. orders not linked to a diagnosis.

It then generates the visit-note PDF and the visit-summary PDF. Going back is allowed until the note is finalized:
discarding an AI draft or un-finalizing the plan.

**SOLACE:**
- the state lives in the URL (`/visits/:id/note?step=`), so reload and deep links work;
- a finalize preflight checklist shows all gates at once instead of a chain of dialogs.

### 7.5 Signature, approval and addendum — [08 §F2–F3](modules/08-visit-note-workflow.md)
- **Unsigned** (completed) → **Signed** (by the note's provider; one click in the reference) → **Closed**
  (approve and close by an approver, or sign and close when the provider holds strict "approve own").
- A signed note can be re-signed after edits until it is closed.
- **Closed → In addendum** (own note; strict permission for others' notes) → **Saved** (the diff is recorded and
  the PDFs regenerated) | **Cancelled** (recorded, nothing applied). One active addendum per note, locked to its
  author.
- **SOLACE adds:**
  - an explicit attestation step on sign;
  - reject / send back with a reason in the approval inbox (missing in the reference);
  - approval aging and reassignment;
  - an actor on every transition.

### 7.6 Orders, results and specimens — [09 §F1–F2](modules/09-clinical-ops.md)
- **Order (orderable value):**
  - `NOT_READY` (written, no catalogue test linked) → `AWAITING_COLLECTION_OR_RESULT` (catalogue test linked, with
    AI suggestions);
  - → `SAMPLE_COLLECTED` → `REPORT_UPLOADED` → `RESULT_RECEIVED` (values entered, extracted by AI, or matched from
    a fax);
  - a specimen rejection returns it to awaiting.
- **Specimen:**
  - `AVAILABLE` (collected, with an accession number) ⇄ `UNAVAILABLE`;
  - → `UNSATISFACTORY` (rejected with conditions; only if no test on it has a result; flags recollection) |
    `ENTERED_IN_ERROR`;
  - "mark received" stamps the receipt time.

### 7.7 Inbound document (fax) — [09 §F8](modules/09-clinical-ops.md)
- **Extraction:** `RECEIVED` → `EXTRACTION_IN_PROGRESS` → `READY` | `ERROR` (reprocess).
- **Review:**
  - `UNDER_REVIEW` → `REVIEWED`: confirm patient, provider or external sender, and type. Non-medical documents are
    filed to the chart; lab, imaging and procedure documents go to result matching.
  - Either state → `ARCHIVED` (a reason is required) → restore.

### 7.8 Official letter — [09 §F5](modules/09-clinical-ops.md)
- Draft → AI-drafted (from a transcript) → edited → PDF ready (any edit clears the PDF) → signed → e-mailed.
- **SOLACE:** an explicit status field. Signed letters are read-only (the reference allows signing twice and editing
  after signing).

### 7.9 Payments and claims — [06 §F3, F5](modules/06-encounters-billing.md), [03 §F4](modules/03-scheduling.md)
- **Payment record (manual):** recorded against one service line. Removal exists in code only.
- **Payment intent (online):**
  - created `PENDING` (a link by e-mail or SMS, or a push to the clinic's card terminal);
  - → `COMPLETED` (by webhook) | `CANCELLED`.
- **Claim status (derived):** No claim yet → Ready to bill (billable insurance services complete) → Claim
  generated.
- **Appointment payment status labels:**
  - Payment pending, Cash partially received, Cash payment cleared;
  - Insurance verified, Billed to insurance, Payment cleared, Claim declined, Billing error.

### 7.10 Patient registration, insurance and eligibility — [04 §F2–F6](modules/04-patients.md)
- **Registration (derived):** Quick-registered (no date of birth) → Incomplete → Complete (acknowledgement plus
  consent document or signature).
- **Flags:** Active ⇄ Inactive (any wizard save re-activates in the reference; SOLACE does not); Regular ⇄ Test;
  portal account: Not activated → Link issued → Activated.
- **Guardian link:** a dependent inherits the guardian's contact details and consents and can't receive activation
  links. The link is locked once set.
- **Insurance card (per priority):** placeholder → editing (manual or AI extraction from card images) → saved ⇄
  draft → history (cancelled or entered in error).
- **Eligibility:** idle → warning (missing prerequisites) → checking (3 s after a relevant change) → active
  (auto-fill, fields locked) | inactive | error. Re-check is manual.

### 7.11 Chart master lists and care plans — [05 §F2–F5](modules/05-phr.md)
- **Master-list entry:**
  - draft → active (auto-saved when the row is complete) → inactive (an end date, or a "No known …" flag ticked)
    ⇄ re-enabled → removed (soft delete);
  - a visit-note export updates or re-activates the entry with the same normalised name.
- **"No known allergies / medications / …" flags:** ticking one end-dates every row (with confirmation); a real
  entry clears it.
- **Care plan:** Draft → Active (needs at least one goal) → Completed | Revoked (both archived and read-only).
- **Goals:** Active ⇄ On hold → Completed | Cancelled.

### 7.12 Remote monitoring — [09 §F6–F7](modules/09-clinical-ops.md), [05 §F8](modules/05-phr.md)
- **Escalation level per patient:** No escalation ⇄ L1 ⇄ L2 ⇄ L3 ⇄ L4, set by the AI triage score. A manual
  override needs a duration (15-minute steps, up to about 60 h) and notes; it expires back to the automatic level.
- **Escalation:**
  - Backlog → Approved → Acceptance in progress → Execution in progress → Closed (resolved or merged);
  - rejections, time-outs and transfers return it to the backlog.

### 7.13 Other machines
| Machine | States | Module |
|---|---|---|
| Session | Signed in → warning (from 2:00) → critical (from 0:20) → signed out; cross-tab sign-out and account switch | [01 §F4](modules/01-auth-shell.md) |
| Password reset / activation | Request code → verify → set password → signed in | [01 §F3](modules/01-auth-shell.md) |
| Notification (inbox item) | Unread → read (opens the target) → removed (reviewed or cleared) | [01 §F5](modules/01-auth-shell.md) |
| Notification delivery | Pending → sent / failed / skipped / cancelled; failed → superseded by a resend | [01 §F5](modules/01-auth-shell.md), [11 §F11](modules/11-settings-access.md) |
| Generated report | Requested → saved with PDF / saved without PDF / failed | [02 §F5](modules/02-dashboards-reports.md) |
| EHI export job | Pending → processing → completed (download; expires after about 7 days) / failed; cancellation requested → cancelled | [11 §F10](modules/11-settings-access.md) |
| Medication import (AI photo or PDF) | Upload → scanning → results / no medications / error → confirm → imported | [05 §F6](modules/05-phr.md) |
| Medication safety / e-Rx sync | Per plan: unchecked → checking → clear / issues; per medication: created in app → synced from e-Rx | [07](modules/07-soap-editor.md) |
| Trackable item | In stock → in transit → consumed, lost, broken, given away or donated | [12](modules/12-inventory.md) |
| Transfer | Open → partly passed on → fully passed on (child transfers form a custody tree). The reference has no receive, cancel or approve; SOLACE adds receipt confirmation | [12](modules/12-inventory.md) |
| Staff account | Active ⇄ inactive; regular ⇄ test; partner-EHR link | [10](modules/10-admin-org.md) |

---

## 8. Business rules (cross-cutting)
**Clinic and time.**
- The clinic switcher sets the clinic for every request (`x-clinic-id`) and the time zone for every date (`X-Timezone`).
- "Today", calendars, filters and timestamps use the clinic's zone, not the device's.
- "All clinics" is available only with the all-clinics permission, and only on the dashboard and staff screens.

**Scheduling** ([03](modules/03-scheduling.md)).
- **Slot engine.** Bookable slots = availability windows − unavailability − clinic holidays, cut into pieces of the
  service's duration.
- **Double booking** is allowed, with a warning and density colours.
- **Holidays** soft-block slots.
- **Who may book or edit:** with "manage all providers" any provider; otherwise only one's own.
- **Patient e-mail links** cancel or reschedule by token, without signing in. Rescheduling is refused once the note
  is finalised.

**Registration and identity** ([04](modules/04-patients.md)).
- **MRN.** Assigned by the system; format `AAA-0000000`.
- **Duplicates.** Detected by e-mail and phone uniqueness only (no demographic match). SOLACE adds a fuzzy
  duplicate check on name, date of birth and phone.
- **Communications.** SMS needs consent; dependents use the guardian's channel.
- **Merge** moves linked clinical records from the duplicate to the survivor, but not demographics, master lists or
  insurance. SOLACE adds a field-by-field merge view.

**Encounters and billing** ([06](modules/06-encounters-billing.md)).
- **Encounter start.** Starting an encounter creates the encounter and an empty invoice. Each service adds an
  invoice item: unit price, quantity, patient responsibility (copay and deductible) and insurance part.
- **Balances.** Balance = billed − paid, per encounter. SOLACE computes it on the server over all rows; the
  reference sums only the current page.
- **CPT selection.** For sick visits it is complexity- or time-based E/M; for well visits it is age-based
  preventive.
- **ICD-10.** A billable ICD-10 code is required to finalize.
- **Claims.** A claim is generated per encounter when billable insurance services are complete.

**Clinical documentation** ([07](modules/07-soap-editor.md), [08](modules/08-visit-note-workflow.md)).
- **Autosave.** Fields save after 3 s idle or on blur. Grid rows save when complete.
- **Addendums.** One active addendum per note.
- **Signing.** Only the note's provider signs. Approval needs "approve own" or "approve other providers".
- **Diagnoses** are verified against ICD-10 (by AI, with candidates).
- **Orders** must link to a diagnosis before finalize.
- **Medication safety** runs on the plan (interactions, allergies, alternatives).

**Chart** ([05](modules/05-phr.md)).
- Encounter data and master lists are separate layers.
- **Export to master lists:** de-duplicates by normalised name, updates changed fields and re-activates inactive
  entries.
- **Import from master lists** pre-fills a new note.

**Orders, results and documents** ([09](modules/09-clinical-ops.md)).
- **Readings and ranges.** Results carry normal and warning ranges per value, and readings outside them are flagged.
- **Rejection.** A specimen can be rejected only while none of its tests has a result.
- **Fax filing.** A fax must be matched to a patient before it is filed.

**Permissions** ([access.md](access.md)).
- A check passes on "any of" the listed keys. Super admin passes every check except strict ones.
- Role changes apply at next sign-in in the reference; SOLACE applies them live.
- Read-only auditor mode blocks every write for that user.

## 9. Notifications and communications
- **Staff inbox:**
  - notifications grouped by category: appointment, plan finalized, addendum, catalogue review, results by severity
    (labs, imaging, medical records), fax, RPM;
  - a live count badge, "Reviewed" per item, and bulk clear.
- **SOLACE's Inbox** merges these with approvals and escalations, adds confirmation for bulk actions, and paginates
  beyond 500 items (the reference stops at 500 while the badge counts more).
- **Delivery channels:** e-mail, SMS, push. Every delivery is logged with attempts, status and reason (the
  notification deliveries screen).
- **Patient communications:**
  - registration-form link and portal activation link (e-mail, SMS or copied link);
  - online payment link;
  - appointment e-mails with cancel and reschedule actions;
  - letters by e-mail;
  - order-note e-mails to external providers.
- **Staff messaging:**
  - direct chats and named topics in a dock;
  - attachments, dictation, read receipts and typing indicators;
  - real-time over a socket.

## 10. Integrations
SOLACE treats each as a replaceable adapter.

| Capability | What the reference app does | Module |
|---|---|---|
| Organisation SSO | OpenID Connect sign-in with an external identity provider; Google sign-in | [01](modules/01-auth-shell.md) |
| MFA | 6-digit code by e-mail or SMS, with resend cool-down | [01](modules/01-auth-shell.md) |
| E-prescribing | Embedded e-Rx vendor frame per patient; prescriptions sync back to the note | [07](modules/07-soap-editor.md) |
| Drug data | RxNorm/RxTerms search, medication safety checks, alternatives | [05](modules/05-phr.md), [07](modules/07-soap-editor.md) |
| Terminologies | ICD-10, CPT, CVX, LOINC, UCUM, SNOMED; provider registry (NPI) and taxonomy lookups | [07](modules/07-soap-editor.md), [10](modules/10-admin-org.md) |
| Eligibility | Clearing-house eligibility checks and benefit details | [04](modules/04-patients.md) |
| Claims | Claim generation and payer list through a billing clearing house | [06](modules/06-encounters-billing.md) |
| Payments | Online payment links; card-terminal checkout with two terminal providers; webhooks | [06](modules/06-encounters-billing.md) |
| Labs | Requisitions with catalogue lab codes; results by upload, AI extraction or fax | [09](modules/09-clinical-ops.md) |
| Fax | Inbound fax queue with AI classification and extraction; outbound order notes | [09](modules/09-clinical-ops.md) |
| Telehealth | Meeting links shared with patients; a video service | [06](modules/06-encounters-billing.md) |
| Speech | Live transcription (two transcription back ends); dictation in forms and chat | [07](modules/07-soap-editor.md) |
| LLMs | Several model providers, a model registry, per-feature model choice, multi-model assessment, quotas with fallback | [07](modules/07-soap-editor.md), [11](modules/11-settings-access.md) |
| Partner EHR / device registry | Sync status of clinics, staff and patients with an external system (RPM devices) | [04](modules/04-patients.md), [10](modules/10-admin-org.md) |
| PDF service | Visit note, visit summary, orders, letters, invoices, reports | several |
| Patient portal | Registration, activation, payments, reports | [04](modules/04-patients.md), [06](modules/06-encounters-billing.md) |

## 11. AI features and guardrails
**Catalogue** (all observed or from code; none was run during the exploration):
- **Interview:** suggested interview questions and exams; transcription of the interview.
- **Drafting:** AI drafts of the S, O, A and P sections; plan generation; a pre-consult summary.
- **Diagnosis:** a live differential diagnosis with likelihood and risk; ICD-10 verification and code candidates.
- **Coding and orders:**
  - order ↔ diagnosis linking;
  - lab-test suggestions;
  - CPT complexity (one or several models).
- **Medications:** safety checks and alternatives; medication import from photos or PDFs.
- **Documents:**
  - insurance-card extraction;
  - fax classification, patient matching and value extraction;
  - report-value extraction for patient-submitted reports;
  - letter drafting from dictation;
  - visit-summary generation.
- **Evidence and quality:** citations for note statements; spellcheck; an investigative flowchart.
- **Monitoring:** RPM triage and early-warning scores.
- **Operations:** AI usage and cost analytics.

**SOLACE guardrails** (principle 3):
1. Every AI output is a **suggestion** in the co-pilot panel. It shows its evidence or citations and a confidence,
   and is accepted, edited or dismissed. Nothing is applied silently.
2. Accepted AI content is labelled in the record and in the audit trail (model, version, prompt id, time).
3. The clinician can always continue without AI. AI failures, time-outs and quota fallbacks are visible but never
   block saving.
4. There is no copying of note content to external chat tools. The reference app has an unreachable function that
   does so; SOLACE has none.
5. Per-tenant model configuration, budgets and usage analytics are kept (AI models and AI analysis).

## 12. Non-functional requirements
- **Security:**
  - MFA for staff and SSO;
  - short-lived tokens with silent refresh;
  - no secrets in the front end;
  - least-privilege payloads (no password hashes or full user records inside list responses);
  - server-side permission checks on every route (rule A1);
  - rate-limited sign-in and code resend.
- **Findings in the reference app to avoid** (observed or from code; no values copied):
  - its public front-end bundle contains test-account credentials and a third-party API key;
  - a services list response includes each patient's full user record, including a password field;
  - receptionist and provider roles can read the tenant-wide audit trail, including IP addresses;
  - several routes have no permission check (statistics, inventory, messages, notification deliveries, manual-note
    editing of any note in any state);
  - editing a role from the list opens with an empty permission set, so saving would wipe the role;
  - forms log clinical data to the browser console.
- **Privacy:**
  - minimum-necessary views;
  - patient data masked in lists where not needed;
  - no clinical data in logs;
  - consent tracking (SMS, terms, accuracy acknowledgement, signature).
- **Audit:** every write recorded with actor, clinic, before and after, IP and user agent; read access to audit
  only for auditors and admins.
- **EHI export:** single patient, selected or whole tenant, with a reason; produced as background jobs with
  downloads.
- **Time and locale:** UTC storage; clinic time zone everywhere; locale-aware dates, numbers and money; every word
  through translatable keys.
- **Performance:**
  - lists paginate on the server with server-side sort and filter across all pages;
  - dashboards load in under 3 s through pre-aggregation (the reference took about 60 s per dashboard fetch on its
    development server);
  - no request fires twice per action.
- **Reliability:**
  - autosave with offline queue and conflict notice;
  - idempotent writes;
  - background jobs (PDFs, exports, eligibility, AI) with visible status;
  - graceful degradation when an integration is down.
- **Accessibility:** WCAG 2.2 AA; every element follows its WAI-ARIA pattern; full keyboard paths; focus traps in
  dialogs (missing in the reference's inventory screens).
- **Devices:** desktop; tablet-first clinical workspaces; phone for the inbox, signing, results and the schedule.
  The reference app's phone navigation is unusable.
- **Versioning:** the client detects a new server version and offers reload; lazy-load failures recover.

## 13. API conventions
**Kept from the reference:**
- REST under `/apis/v1`;
- list responses `{records, meta: {total, count, per_page, page, pages}}`;
- query `page`, `per_page`, `searchString`, `filters` (JSON), `sort`, `order`;
- headers `x-clinic-id` and `X-Timezone`;
- server-sent events for streamed AI responses;
- sockets for live counts, chat and refresh.

**SOLACE adds:**
- cursor pagination for large lists;
- explicit transition endpoints (`POST /<entity>/:id/transitions {to, reason}`) instead of status PATCHes;
- idempotency keys on payments and claims;
- uniform error bodies `{code, message, details, traceId}`.

The reference app's endpoint inventory (about 1,600 method and path pairs over about 140 resources) informed the
module files' API sections.

## 14. Demo data (for the SOLACE build)
All invented; no reference data is reused. The data set:
- **Organisation:** 2 hubs and 4 clinics in two time zones.
- **Staff:** 1 super admin, 2 clinic admins, 1 billing admin, 3 receptionists, 4 medical assistants, 6 providers (one
  supervising), 1 note closer, 1 lab technician, 1 auditor, 2 inventory staff.
- **Patients:** 120, including 10 dependents with guardians, 15 with secondary insurance and 5 inactive.
- **Schedules:** 6 weeks of availability and appointments across every status, 2 clinic holidays, 10 waiting-list
  entries.
- **Visits and notes:** 60 encounters with services in every state, and visit notes in every one of the 12 states,
  including 5 closed notes with addendums.
- **Clinical work:**
  - orders and results, with values out of range;
  - specimens in each state;
  - 3 rejected specimens awaiting recollection;
  - 20 inbound faxes across review states;
  - 8 letters.
- **Billing:** payments of each method, online intents in each state, claims in each status.
- **Chart:** master lists and care plans for 30 patients.
- **Monitoring and inventory:** RPM patients across escalation levels; an inventory catalogue with a custody tree.
- **Accounts:** demo sign-ins per role, recorded in the seed (never hard-coded in the client).

## 15. Non-goals and phase 2
- **The patient portal** (registration, activation, payments, report upload, appointment self-service). SOLACE
  exposes the staff side of each and the APIs it needs.
- Native mobile apps (the web app is responsive and installable).
- Direct device integrations for RPM beyond reading the device registry's vitals.
- Building our own e-prescribing, clearing-house, fax or telephony services: these are vendor adapters.
- Inventory links to clinical work (consuming vaccines on an encounter, issuing RPM devices). The reference has none;
  phase 2 for SOLACE.

## 16. Open questions
Each module lists what could not be seen and why; most of it was server behaviour behind actions that were
deliberately not executed. The main ones:
1. Server-side effects of sign, approve, finalize and claim generation (notifications, PDFs, billing hand-off)
   ([08](modules/08-visit-note-workflow.md), [06](modules/06-encounters-billing.md)).
2. The remote-monitoring dashboard and escalation workflow live: no test role holds its strict permission
   ([09](modules/09-clinical-ops.md)).
3. Approver roles (note closer, supervising provider) were seen only through the super admin's bypass
   ([08](modules/08-visit-note-workflow.md)).
4. Inventory back end: not deployed in the explored environment ([12](modules/12-inventory.md)).
5. Own-provider-only scheduling: no test role is restricted ([03](modules/03-scheduling.md)).
6. The patient portal's side of every patient-facing flow.

## 17. How this spec was produced
- **Signing in:** four built-in test roles (super admin, receptionist, medical assistant, provider), signed in
  through the site's own role cards. The clinic with the most data was used.
- **Look-only guard:** a guarded headless browser that:
  - aborted every non-GET request (except sign-in and a few read-only searches);
  - blocked side-effect GETs and third-party AI and video calls;
  - swallowed clicks on commit buttons.

  The only requests that went through were the four sign-ins.
- **Writes the site tried on its own were aborted:** note workflow-state updates on open, spellcheck, vitals
  import, report AI runs, chat and socket posts.
- **Twelve parallel explorations,** one per module, each also read the front-end code. That code supplied
  validators, option lists, permission checks, endpoints and payloads. Facts are marked *observed*,
  *(from code)* or *(inferred)*.
- **Checks on this folder:**
  - no reference brand names, hosts or secrets;
  - no personal data;
  - every Mermaid diagram parses;
  - every route each role could open appears in the module files.
