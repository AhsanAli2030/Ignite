# Visit note (SOAP) editor and clinical decision support

> Part of the SOLACE Clinic spec ([README](../README.md)). Written from a look-only exploration of the reference app (28 Oct 2026); *(from code)* = read from its front-end code, *(inferred)* = an action not executed.

> Group `soap-editor`. Facts are *observed* (live, guarded browser) or *(from code)* (bundle analysis). Signing, approval, addenda and the completed-notes list belong to the **`visit-note-workflow`** section; this section links there. Parts A–D below are the per-area deep dives; the shell part comes first. Third-party vendor names (e-prescribing, reference lab, speech, avatar, LLM vendors) are written generically, including inside API paths and keys (`<erx-vendor>`, `eRxVendor…`, `refLab…`).

## Overview

The visit note editor is the reference app's main clinical screen: one page where the medical assistant (MA) runs the
pre-consult and the healthcare provider (HP) runs the consult. They capture the encounter by voice and forms, review
AI-generated content, code diagnoses (ICD-10) and E/M (CPT), place orders and prescriptions, and finalize and sign the note.

- **Users.** The MA (role key `NURSE_RN`, UI name "Medical Assistant") does the pre-consult: the interview, patient
  summary, histories, medications, allergies and vitals. The HP (`HEALTHCARE_PROVIDER`) does the consult, the
  assessment, the plan and the signature. The super-admin (SA) and the receptionist (RC) mostly open notes read-only.
  Each role's permissions are listed under "Role × state matrix" below.
- **How it is built.** It is a **state-driven wizard**. The note's `soapNoteState` has 12 values
  (`SOAPNOTE_START` … `SOAPNOTE_CLOSED`/`SOAPNOTE_CANCELLED`). The state decides:
  - which *step* component fills the body (interview dashboard, editable SOAP form, completed-PDF view);
  - which form tabs appear;
  - which header actions appear (Next, Finalize, Finalize Plan, Sign, Re-Sign …).

  Inside the editing steps the screen has **two panes**. On the left is the form panel with section tabs and chips. On
  the right is a live document preview (**Preview / CPT / Pre-consult / Consult**) that scrolls along with the field
  being edited.
- **AI.** AI is everywhere:
  - suggested interview questions and exams;
  - a live differential with likelihood and risk;
  - automatic ICD-10 verification;
  - AI drafts of the S/O/A/P sections with keep/clear ticks;
  - plan generation from diagnoses;
  - AI order↔diagnosis linking;
  - medication safety checks and alternatives;
  - CPT complexity (single- or multi-model);
  - an investigative flowchart;
  - citations;
  - visit-summary generation and spellcheck.
- **How it connects to other modules.** You reach the editor from:
  - Services (row actions **Pre-Consult / Consult / View Visit Note / Resume**);
  - Appointments and Encounters;
  - Completed visit notes, the approval list and Order notes;
  - patient-report review (the orderable-value drawer).

  From the editor you reach:
  - the PHR (new tab; master lists; import/export to master lists);
  - Orders, specimens and order PDFs;
  - RPM/CCM enrolment;
  - telehealth links;
  - previous notes.

  Signing, approval, addenda and the completed list are documented in the **`visit-note-workflow`** section. This
  section only links to them.
- **Route fact (observed).** The page URL is **`/dashboard/visit-note?section=<STATE>&…`**, not `/visit-note/:id`.
  The opening screen puts the note id into an in-memory navigation service (`setSoapNoteId`) and then navigates. A
  deep link or reload therefore loses the id, and the page logs "No visit note ID found. Cannot load Visit note." and
  redirects to the last visited page (or Services) after 1 s. The route table still declares `:id`, `avatar` and
  `<speech-vendor>` children. In the parts below, "`/dashboard/visit-note`" means this page.
- **Evidence.** The following were opened **live**, all through the guarded browser:
  - provider: an in-progress note in `CONSULT_EDIT_SOAP` with an AI plan draft (`np-step2`), a `CONSULT_INTERVIEW`
    note (`np-step1`), a `CONSULT_PLAN_FINALIZED` note and a signed `CONSULT_COMPLETE` note (`np-step4`);
  - MA: the same in-progress note (read-only) and a `PRECONSULT_EDIT` note (`rn-step2`);
  - SA: the in-progress note (read-only);
  - the avatar and speech test pages.

  Everything else is *(from code)*. The four parts that follow (Subjective/Objective, Assessment, Plan,
  AI/voice/steps) were extracted from the bundle and checked against these live views; the live observations are
  folded in below.

## Screen inventory

### Shell, header and preview (this part)

| Screen / element | Route / how to open | SA | RC | MA | HP | Kind |
|---|---|---|---|---|---|---|
| Visit note page (shell, `app-soap-note`) | `/dashboard/visit-note?section=…` via Services row action **Consult / Pre-Consult / View Visit Note / Resume**, Completed notes **View Visit Note**, approval list, Order notes, Appointments, PHR, orderable drawer | ✓ (ro unless own note) | ✓ ro (has `SERVICEINSTANCE_ACTION_VIEW_SOAP_NOTE`) | ✓ (pre-consult edit; consult ro) | ✓ | page |
| Header row 1 (patient line, vitals chips, actions) | always | ✓ | ✓ | ✓ | ✓ | region |
| Extended header (row 2: screening header, Labs, + Screenings, Visit Summary, Order PDFs, pin) | hover/focus on header; pin to keep | ✓ | ✓ | ✓ | ✓ | region |
| Progress nav ("Step n / N" + state name) | header, active steps | ✓ | ✓ | ✓ | ✓ | region |
| Patient chart hover card | hover/click patient name or ⓘ | ✓ | ✓ | ✓ | ✓ | popover |
| Vital trend popover ("<VITAL> MONITOR") | click a vital chip | ✓ | ✓ | ✓ | ✓ | popover |
| Chart results info ("Labs ▾") | header row 2 | ✓ | ✓ | ✓ | ✓ | popover |
| PHR split button + PHR menu | header | `PHR_ACCESS` | ✓ | ✓ | ✓ | menu |
| Documents menu (previous visit/order notes) | header "Documents ▾" | ✓ | ✓ | ✓ | ✓ | menu |
| Screenings-to-administer dialog | screenings badge / "+ Screenings" | ✓ | ro | ✓ | ✓ | dialog |
| Create RPM / CCM dialog | header "RPM" | ✓ | – | ✓ | ✓ | dialog |
| Share telehealth link menu (Copy Link / Send Email / Send SMS) | header more-menu (tele visits) | `SERVICEINSTANCE_ACTION_SHARE_PATIENT_MEETING_LINK` | ✓ | – | ✓ | menu |
| Settings drawer (AI behaviour + visit-note settings) | header ⚙ (interview / pre-consult steps) | ✓ | – | ✓ | ✓ | drawer |
| Form panel: tab strip, section chips, View All, preview toggle, collapse, splitter, drop-to-delete | editing steps | ✓ | ro | ✓ | ✓ | region |
| Info tab | form tab "Info" | ✓ | ro | ro | ✓ | tab |
| Investigate tab | form tab "Investigate" | ✓ | ro | ro | ✓ | tab |
| Screening tabs (one per administered screening) | form tabs, e.g. "Depression Screening" | ✓ | ro | ✓ | ✓ | tab |
| Preview panel (Preview / CPT / Pre-consult / Consult, Generate Citations) | right pane in editing steps | ✓ | ro | ✓ | ✓ | panel + tabs |
| Document viewer (PDF host) | Visit Summary / Order PDFs / Documents menu | ✓ | ✓ | ✓ | ✓ | dialog |
| Completed note view (two PDF viewers) | state `CONSULT_COMPLETE` / `CLOSED` | ✓ | ✓ | ✓ | ✓ | step |
| Switch Visit Type confirm | visit-type badge ▾ (interview step) | ✓ | – | ✓ | ✓ | confirm |
| Finalize mode chooser ("Default Mode / Narration Mode") | finalize | ✓ | – | ✓ | ✓ | dialog |
| Avatar demo page | `/dashboard/visit-note/avatar` (URL only) | ✓ | ✓ | ✓ | ✓ | page |
| Speech test page | `/dashboard/visit-note/<speech-vendor>` (URL only) | ✓ | ✓ | ✓ | ✓ | page |
| Note-time breakdown chart | stats dashboard (not the editor) | `VIEW_DASHBOARD` | | | | widget |

The more detailed inventories of the four parts follow.

### Part A — Subjective & Objective

| Screen / element | Route / how to open | SA | RC | MA | HP | Kind |
|---|---|---|---|---|---|---|
| Subjective tab | `/dashboard/visit-note` → tab "Subjective" | ✓ | ✓¹ | ✓ | ✓ | tab |
| HPI block + HPI mode switch | Subjective → "History of Present Illness (HPI)" | ✓ | ✓¹ | ✓ | ✓ | section |
| HPI mode change confirmation | toggle Multiple/Single field when HPI has data | ✓ | – | ✓ | ✓ | dialog |
| Review of Systems | Subjective → "Review of Systems (ROS)" | ✓ | ✓¹ | ✓ | ✓ | section (accordion) |
| History list sections (8) | Subjective → PMH, Surgical, Current Medications, Allergies, Screenings, Previous Vaccinations, Family, Social | ✓ | ✓¹ | ✓ | ✓ | record grids |
| Female Health | Subjective (female patients only) | ✓ | ✓¹ | ✓ | ✓ | section |
| Allergy code verification ("Select Allergies & Codes") | Allergies header → "Verify Allergies & Codes" | ✓ | – | ✓ | ✓ | dialog |
| Medication code verification ("Select Medications & Codes") | Current Medications header → "Verify Medications & Codes" | ✓ | – | ✓ | ✓ | dialog (Part B's code-candidate dialog) |
| Import from master list (per section) | section header → "Import" | ✓ | – | ✓ | ✓ | dialog |
| Export to master list (per section) | section header → "Export" | ✓ | – | ✓ | ✓ | dialog |
| Import into visit note (all sections + height) | shell action (see shell part) | ✓ | – | ✓ | ✓ | dialog |
| Export Master Data (all sections, AI pre-review) | shell header / more-menu upload action (`openExportToMasterList`) | ✓ | – | ✓ | ✓ | dialog |
| Screening ↔ problem link | Screenings row → link icon | ✓ | – | ✓ | ✓ | dialog (lazy chunk) |
| Objective tab | `/dashboard/visit-note` → tab "Objective" | ✓ | ✓¹ | ✓ | ✓ | tab |
| Vital Signs | Objective → "Vital Signs" | ✓ | ✓¹ | ✓ | ✓ | section |
| Repeated BP | Objective → "Repeated BP" | ✓ | ✓¹ | ✓ | ✓ | record grid (table) |
| Physical Examination | Objective (hidden in pre-consult states) | ✓ | ✓¹ | ✓ | ✓ | section |
| Lab Results & Imaging (free text) | Objective | ✓ | ✓¹ | ✓ | ✓ | section |
| Vital trend card/dialog | header vitals chips (shell) | ✓ | ✓¹ | ✓ | ✓ | dialog |
| Ask questions (AI suggested questions / exam suggestions) | NP/RN interview step (Part D) | ✓ | – | ✓ | ✓ | panel |
| Spelling suggestions popover | any text field with a flagged word | ✓ | – | ✓ | ✓ | popover |

¹ Receptionist (RC) holds `SOAPNOTE_READ_RECORD` and `SERVICEINSTANCE_ACTION_VIEW_SOAP_NOTE`, so it can open a note,
but whether it may edit is the shell's decision (`canManualEdit`); expect read-only. Nurse = Medical Assistant (MA,
role `NURSE_RN`): lacks `SOAPNOTE_EDIT_PROVIDER_FIELDS`, so the shell limits it to the pre-consult (RN) steps where
Subjective/Objective are editable; provider (HP) has `SOAPNOTE_EDIT_PROVIDER_FIELDS` and edits all steps. The forms
themselves never check permissions — they only obey `readOnlyMode`. *(inferred from the permission lists + code)*

---

### Part B — Assessment & clinical decision support

| Screen / dialog | How to open | SA RC MA HP | Kind |
|---|---|---|---|
| Assessment & Plan tab (container, sub-tabs Plan / A&P / Assessment) | note form tab "Assessment & Plan" (consult states) | ✓ ro ro* ✓ | tab |
| Assessment form — combined A&P (grouped) | A&P sub-tab | ✓ ro ro* ✓ | tab body |
| Assessment form — lists (DD / Problem List / Z codes / To Be Decided) | Assessment sub-tab (SOA state), assessment-for-plan dialog | ✓ ro ro* ✓ | tab body |
| Add Diagnosis type chooser | "Diagnosis" menu → Add from search / favourites / master list | ✓ – – ✓ | dialog |
| ICD-10 search dialog | type chooser step 2; click a Diagnosis/ICD-10 cell | ✓ – – ✓ | dialog |
| Select group dialog | Move to Differential (≥2 groups) | ✓ – – ✓ | dialog |
| Differential group edit dialog | group edit (flag-disabled) / add group | ✓ – – ✓ | dialog |
| Verify Diagnoses & Codes → AI progress → Clinical selection → Replacement confirm | lists header button | ✓ – – ✓ | dialogs |
| Verification badge hover card, progress ring | interview AI panel / assistant views | ✓ – – ✓ | popover / control |
| Suggested ICD-10 match dialog | click "Suggestion" badge | ✓ – – ✓ | dialog |
| Billable options dialog | click non-billable verified badge | ✓ – – ✓ | dialog |
| Diagnoses-need-review dialog | leaving the interview step | ✓ – – ✓ | dialog (gate) |
| Delete confirmations, Delete DD Group, Rule out diagnosis, undo toast | row/group delete, drag-to-delete, set "Ruled out" | ✓ – – ✓ | dialogs / toast |
| Link ICD-10s with Plan (Relink All? / Relink these orders?) | Link menu, header buttons | ✓ – – ✓ | menu + confirm |
| Manage Linked Diagnoses | order row → link diagnoses (Part C row) | ✓ – – ✓ | dialog |
| Import from / Export to Master ICD-10 List | "Add from master list", Import / Export buttons | ✓ – – ✓ | dialogs (Part A) |
| Favourite diagnoses overlay / sets | ★ on row, "Add from favorites" | ✓ – – ✓ (provider perm.) | overlay (Part C) |
| Assessment-for-plan dialog + validation prompts | "Generate plan" (single LLM path) | ✓ – – ✓ | dialog |
| ICD-10 validation dialog, To-Be-Decided / unlinked-orders gates | Finalize Plan / Finalize note | ✓ – – ✓ | dialogs (gate) |
| CPT tab — sick (complexity / time) + multi-LLM complexity dialog | preview panel tab "CPT" (plan edit states) | ✓ ro ro ✓ | tab + dialog |
| CPT tab — well (preventive) | preview panel tab "CPT" on well visits | ✓ ro ro ✓ | tab |
| CPT Codes panel + complexity reason dialog | Appointments row action "CPT codes" | per scheduling module | modal |
| Investigate tab + Flowchart Code dialog | note form tab "Investigate" | ✓ ro ro ✓ | tab + dialog |
| Assessment preview | preview panel | ✓ ✓ ✓ ✓ | panel |
| Diagnosis search keywords | Settings → Diagnosis keywords tab | ✓ ✓ ✓ ✓ (settings perms) | settings page |

✓ = editable — but only for the note's own provider (or a note with no provider yet); any other user, including SA,
gets the consult states read-only unless the global "super-admin SOAP access bypass" setting is on (code:
`hasSuperAdminSoapBypass`); audit read-only users (`AUDIT_READ_ONLY_ACCESS`) and closed/completed notes are always
read-only. ro = read-only; ro* = MA works the pre-consult states where this tab does not exist; on a provider's consult
note the nurse sees it read-only. "–" = the control is hidden because the surrounding tab is read-only for that role.

---

### Part C — Plan — orders, favourites, medications

| Screen / element | How to open | Roles (SA RC MA HP) | Kind |
|---|---|---|---|
| Plan — flat layout | A&P tab → `Plan` sub-tab | SA ✓ RC (read) MA ✓ HP ✓ — editing depends on note state / `readOnlyMode` | tab panel |
| Plan — grouped by diagnosis | A&P tab → `A&P` sub-tab | same | tab panel |
| Order section cards (Labs, Imaging, Procedures, Referrals, Prescribed Medications, Recommended Vaccinations) | inside both layouts | same; ★ favourites only for `SOAPNOTE_EDIT_PROVIDER_FIELDS` | card list |
| Lab test search ("Add Lab Order"/"Edit Lab Order") | `+ Add Lab Order` → Add from search / click Name or Code cell | editors | dialog (`app-generic-search-select-dialog`) |
| Common Lab Orders | `Add Lab Order` (default add path) | editors | dialog (`app-common-lab-order-template-dialog`) |
| Add Custom Lab Test | lab search → empty result → "Add a custom lab order" | editors | dialog (`app-add-custom-lab-test-dialog`) |
| Procedure search ("Add Procedure"/"Edit Procedure") | `Add Procedure Order` / click Name or Code | editors | dialog (generic search-select) |
| Medication search (RxTerms) | `Add Medication` / click Name or Code | editors | dialog (`app-add-medication-rxterms-dialog`) |
| Select … & Codes (verify) | header button **Verify Medications & Codes** | editors | dialog (`app-clinical-selection-dialog`) |
| Orders confirmation ("Ready All …") | header **Ready All Lab/Imaging/Procedure Orders / Vaccinations**, or click a "Not Ready Yet" status pill | editors | dialog (`app-orders-confirmation-dialog`) |
| Order PDFs viewer | header **Orders** / **View PDF** | all who see the plan (allowed in read-only) | dialog / preview panel |
| Manage Linked Diagnoses | 🔗 icon on an order card | editors | dialog (`app-diagnosis-management-dialog`) |
| Link Diagnoses (batch grid) | section-level link control on an order list | editors | dialog (`app-order-diagnosis-batch-dialog`) |
| Favourites overlay | ★ on a row, or **Add from favorites** | HP (and SA via bypass) | anchored overlay (`app-favorites-overlay`) |
| Create / Edit Favorite Set | favourites overlay → `Favorite Sets` tab → **Create Set** / ✎ | HP | dialog (`app-favorite-set-dialog`) |
| Add favourite picker | favourite set dialog → **+** on a section | HP | anchored overlay (`app-add-favorite-overlay`) |
| Medication safety widget | A&P sticky chrome (Plan sub-tab) / plan form | editors | inline status bar |
| Medication safety (single) | click a row's safety indicator | editors | dialog (`app-medication-safety-dialog`) |
| Review Medications | widget **Review** / header **Review Medications** | editors | dialog (`app-medication-review-dialog`) |
| Alternative Medications | row ↻ "Generate an alternative" | editors | dialog (`app-medication-alternative-dialog`) |
| E-Prescription | header **E-Prescribe** | HP (needs e-Rx prescriber set-up) | full-screen dialog with external iframe (`app-e-prescription-dialog`) |
| Prescription Details | (code path `showPrescriptionDetails`) | HP | dialog (`app-show-prescription-details`) |
| e-Rx sync-status menu | click a medication row's sync icon | HP | anchored menu |
| Export to Master Medication List / Import | header **Export** / **Import** / **Import Current Meds** | editors with PHR master logic | dialog (generic export/import — Part A owns the generic dialogs) |
| Order result viewer | click a "Report uploaded"/"Result received" status pill | all | drawer (`app-orderable-value-form`, read-only) |
| Patient report approval | click the "Pending approval" supplement pill | users with report-review rights | dialog (96vw) |
| Plan instructions transcriber | `Plan Instructions` tab (state EDIT_SOA) | HP | tab |
| Screenings (header badge, selection, link, viewer) | header screening badge / plan | see § Screenings | dialogs |

Role notes (from JWT permissions in the saved sessions): `provider` (HEALTHCARE_PROVIDER) has `SOAPNOTE_EDIT_PROVIDER_FIELDS` → sees favourite ★ buttons (`showFavorite` is forced to `false` for everybody else: `arrayConfigs = configs.map(c => ({...c, showFavorite: c.showFavorite ? isDoctor : false}))`). `nurse` (NURSE_RN = Medical Assistant) lacks it → no favourites, and the AI/finalize controls of the shell are gated elsewhere. `superadmin` has `SUPER_ADMIN` (bypasses most checks). `receptionist` can open notes read-only (`SOAPNOTE_READ_RECORD`). Whether a user can *edit* the plan is driven by the editor's `readOnlyMode` (note state, addendum mode, signed/closed), not by a plan-specific permission.

---

### Part D — AI, voice and the guided step flow

| Screen / element | Route / how to open | Roles (SA RC MA HP) | Kind |
|---|---|---|---|
| Step host (body switcher) | inside `/dashboard/visit-note` | all who can open the note | region |
| RN step 1 — Pre-consult interview | state `SOAPNOTE_PRECONSULT_INTERVIEW` (default on a START note) | MA (also HP/SA if they open it) | step |
| RN step 2 — Pre-consult (editable) | state `SOAPNOTE_PRECONSULT_EDIT` | MA, HP | step |
| NP step 1 — Consult interview | state `SOAPNOTE_CONSULT_INTERVIEW`, visit note | HP | step |
| Order-only step 1 — Order interview | state `SOAPNOTE_CONSULT_INTERVIEW`, order-only note | HP / order-note editors | step |
| NP step 1b — Multi-LLM assessment | state `SOAPNOTE_CONSULT_MULTI_LLM_ASSESSMENT` | HP | step |
| NP step 2 — Note editor (S/O/A&P) | states `EDIT_SOA`, `EDIT_SOAP`, `PLAN_FINALIZED`, or addendum mode | HP (read-only for others) | step |
| NP step 4 — Completed note PDFs | states `CONSULT_COMPLETE`, `CLOSED` (not addendum) | all viewers | step |
| To-be-decided bar | top of NP step 1 | HP | bar |
| Placement decisions bar ("Decision log") | NP step 1 (global FAB + per-list chips) | HP | menu/popover |
| Decision undo stack | bottom-centre toasts on NP step 1 | HP | toast stack |
| Interview transcriber panel (confidence panel + enhanced transcriber dock) | bottom of NP step 1 | HP | dock + drawer |
| Assessment confidence panel | bottom-left floating card in NP step 1 | HP | floating card |
| Diagnosis hover card | hovering a diagnosis count in NP step 1 | HP | tooltip card |
| Interview timer | NP step 1 corner + header | MA/HP during interview states | badge |
| AI progress modal | any AI generation | all who can generate | dialog |
| Multi-LLM option dialog ("Generate plan / Thorough Assessment") | Next from Consult interview | HP | dialog |
| Multi-LLM configuration dialog | "Start with assessment" / "Use Multi-LLM for Assessment" | HP | dialog |
| Assessment-for-plan dialog | single-LLM plan path (Part B documents its body) | HP | dialog |
| Plan disclaimer dialog ("Disclaimer and Terms of Use") | before each plan generation from `EDIT_SOA` / regenerate | HP | dialog |
| Overwrite / unassigned-action / retry dialogs | during generation | HP | dialogs |
| Finalize Pre-Consultation dialog | Next from Pre-consult (editable) | MA | dialog |
| Finalize Plan / Finalize SOAP note confirmation | Next from Edit SOAP / Plan finalized | HP | dialog |
| Process-previous-calls dialog | changing LLM model during an interview | HP/MA | dialog |
| Transcription-in-progress guard dialog | Back/Next while recording | MA/HP | dialog |
| AI settings drawer ("Settings") | header gear button | MA/HP with edit rights | drawer |
| Transcriber v1 (`app-transcriber`) | inside RN step 1, order-only step 1, plan instructions, enhanced dock | MA/HP | panel |
| Transcriber v2 (`app-transcriber-new`) | same places (default); standalone at `/dashboard/visit-note/<speech-vendor>` | MA/HP | panel / page |
| Enhanced transcriber dock (`app-transcriber-enhanced`) | NP step 1 footer | HP | dock + drawer |
| Telehealth shell (inside transcriber v2) | "Start Video Call" | HP/MA | embedded iframe window |
| Audio analyzer (waveform/FFT) | inside transcribers while recording | MA/HP | widget |
| Patient–Doctor dialog editor (testing) | transcriber v1 testing section | dev/test | dialog |
| Close Video Meeting? | closing the telehealth window | MA/HP | dialog |
| Plan instructions transcriber | "Provider Instructions" tab (NP step 1b, A&P) | HP | panel |
| Avatar page | `/dashboard/visit-note/avatar` (typed URL only — no menu entry found) | anyone passing the module guard (same permissions as the editor) | page |
| Speech page | `/dashboard/visit-note/<speech-vendor>` (typed URL only) | same | page |
| Master-list import dialog ("Import from Master Lists") | auto on a fresh note / PHR menu | MA/HP | dialog |
| AI draft banner + per-field / per-group draft toggles | when the note holds an AI draft | HP (owner) | banner + checkboxes |
| Multi LLM Complexity Analysis dialog | CPT header (Part B) | HP | dialog |
| Citations (markers, sources, detail preview) | note preview / A&P | HP | inline + dialog |
| Narration preview | note preview "narration" mode | HP | panel |

(SA = Super Admin, RC = Receptionist, MA = Medical Assistant / nurse, HP = Healthcare Provider. Opening the editor at
all needs one of `VIEW_SERVICES, VIEW_APPOINTMENTS, VIEW_SOAP_NOTE_APPROVAL, VIEW_SOAP_NOTE_SIGNED,
VIEW_SOAP_NOTE_ADDENDUM, EDIT_ORDER_ONLY_NOTE, VIEW_ORDER_NOTE` — route table.)

## How a note is opened (entry points)

- **Route / entry:** `/dashboard/visit-note` with query params. The opener calls `navigationService.setSoapNoteId(id)`
  (and `setAppointmentId`, `setLastVisitedPage`) before navigating *(from code)*. The query params are:

  | param | meaning |
  |---|---|
  | `section` | requested state; the default is `SOAPNOTE_PRECONSULT_INTERVIEW`, and the database state wins via `resolveDbState` |
  | `openedInCancelledState=true` | opened from a cancelled service |
  | `readonlyMode=true` | open read-only |
  | `fromApprovalTable=true` | opened from the approval list |
  | `fromCompletedTable=true` | opened from the completed list |
  | `openAddendum=true` | open straight into the addendum |
  | `openAddendumHistory=true` | open the addendum history |

  `soapNoteId` and `appointmentId` are never in the URL.
- **Openers and their rules** *(from code; labels observed)*:

  | From | Action (exact label) | Navigates with | Guards / messages |
  |---|---|---|---|
  | Services list row | **Pre-Consult** (`SERVICEINSTANCE_ACTION_PRE_CONSULT`) | no `section`; `readonlyMode` if the user is read-only | Error dialog **"Cannot return to pre-consult once the consult is underway or completed."** if the state is not START/PRECONSULT_* (observed). "Invalid patient data for preconsult". |
  | Services list row | **Consult** (`SERVICEINSTANCE_ACTION_CONSULT`) | `section=SOAPNOTE_CONSULT_INTERVIEW` (or `_COMPLETE` for complete services), `openedInCancelledState` | If the state is START (or there is no note): confirm **"Start consult without pre-consult?"** — "Pre-consult has not been started for this encounter. Do you want to start the consult anyway?" [**Start consult anyway**] [Cancel]. If a pre-consult is in progress (non-read-only users): **"Cannot open consult while preconsult is in progress. Please complete or finalize the preconsult first."** Another check: "…the SOAP note of <name>. You cannot open its consult." (another provider's note). |
  | Services list row | **View Visit Note** (`SERVICEINSTANCE_ACTION_VIEW_SOAP_NOTE`) | as Consult, plus `readonlyMode=true` unless the user is the note's doctor (or the super-admin bypass is on) | observed: MA and SA got `readonlyMode=true` on an HP's note |
  | Services list row | **Resume** (primary row button on in-progress rows) | continues the current step | – |
  | Completed visit notes row | **View Visit Note** / **Open Visit Summary** (context menu on row click) | `section=SOAPNOTE_CONSULT_COMPLETE&fromCompletedTable=true` (observed) | "Invalid Appointment ID for consult", "Invalid Visit Note ID", "Visit Summary is not available for this Visit note." |
  | Completed list (addendum) | Continue addendum | `+openAddendum=true` | "Only addendums in progress can be continued.", "This addendum is being edited by another user. You cannot continue it." (→ `visit-note-workflow`) |
  | Approval list | open | `section=SOAPNOTE_CONSULT_INTERVIEW&fromApprovalTable=true` | → `visit-note-workflow` |
  | Order notes list | row / "Order note" | `section=<note state>` (default `SOAPNOTE_CONSULT_EDIT_SOAP`); a new order note is created by `POST /soap-note {patientId, doctorId}` with the toast "Order Note created for <patient>" | "Error creating order note" |
  | Appointments | open note / navigate to note | `section=SOAPNOTE_CONSULT_INTERVIEW` or none | – |
  | Orderable/result drawer | open visit note / addendum history | none / `openAddendumHistory=true` | – |
  | Documents menu (in the editor) | a previous visit or order note | opens that note | – |
- **Missing id:** the console logs "No visit note ID found. Cannot load Visit note." and, after 1 s, the app navigates to
  the last visited page or `/dashboard/service-instances` (observed on a direct URL load).
- **No note yet:** for an appointment without a note the loader can create one blank
  (`POST /soap-note {noteDateInt, appointmentId}`) *(from code)*.
- **UX notes:** You cannot bookmark, share or reload a note: a reload throws you out, so the id must go in the URL.
  Read-only depends on *how* you opened the note (Consult vs View), not only on permissions. Two lists open notes with
  different `section` hints.

## Visit note page — shell (`app-soap-note`)

- **Route / entry:** see above. On load the page reads *(observed GETs)*:
  - `GET /soap-note/:id`
  - `GET /soap-note/:id/chart-snapshot`
  - `GET /soap-note/:id/addendum/history`
  - `GET /soap-note/vitals-trend?patientId&currentSoapNoteId&currentSoapNoteNumber`
  - `GET /patients/blood-pressure/:patientId?currentSoapNoteNumber`, `GET /patients/body-temperature/:patientId`
  - `GET /resultable/objective` (vital ranges)
  - `GET /screening/questionnaires`, `GET /screening-type`
  - `GET /imaging-type?per_page=1000`, `GET /vaccination-type?per_page=1000`, `GET /provider-taxonomy?per_page=1000`
  - `GET /rpm/register-patient/diagnosis-options`

  On open it also *writes* (observed, all aborted by the guard):
  - `PATCH /soap-note/:id/visit-workflow-state` (records the workflow step; once per open);
  - `POST /soap-note/:id/spellcheck` (automatic spellcheck of the note text).

  Opening the **Investigate** tab fired `POST /soap-note/investigative-flowchart` (auto-generation).
- **Roles:** the editor is open to anyone with one of the route permissions (`VIEW_SERVICES`, `VIEW_APPOINTMENTS`,
  `VIEW_SOAP_NOTE_APPROVAL`, `VIEW_SOAP_NOTE_SIGNED`, `VIEW_SOAP_NOTE_ADDENDUM`, `EDIT_ORDER_ONLY_NOTE`,
  `VIEW_ORDER_NOTE`). The provider-only fields need `SOAPNOTE_EDIT_PROVIDER_FIELDS` (HP has it; MA and RC do not).
  Signing needs `SOAPNOTE_SIGN_RECORD` and addenda need `SOAPNOTE_START_ADDENDUM` (HP). See the "Role × state matrix".
- **Purpose:** host the step that matches the note state, with a shared header, docks and drawers.
- **Layout (observed):**
  1. **Global app top bar** is hidden in active steps (immersive mode: `isNavImmersiveStep`, true for every
     non-terminal, non-cancelled state) and shown in completed/closed views. A floating ☰ button opens the side nav.
  2. **Header row 1** (sticky): patient line on the left, vitals chips in the middle, actions on the right.
  3. **Header row 2** ("extended header"): expands on hover after 200 ms, collapses after 300 ms, stays open while it has
     focus, and can be pinned with 📌 ("Pin header open" / "Unpin header"). It holds the screening header,
     "Labs ▾", "+ Screenings", "Visit Summary", "Order PDFs" and the plan-finalized banner.
  4. **Body = step host**, which picks one step component by state (table below).
  5. **Docks:**
     - in the interview steps: the readiness gauge (bottom-left), the transcriber dock (bottom-centre) and the interview timer;
     - in the editing steps: the left form panel and the right preview panel, with a draggable splitter between them;
     - the decision undo stack (toasts) at the bottom.
  6. **Drawers:** the settings drawer (right) and the messaging chat panel (global, bottom-right).
- **Step host — which body shows** *(from code, confirmed live for np-step1, np-step2, np-step4, rn-step2)*:

  | `soapNoteState` | Display name (`displayNames`) | Body component | Progress label (visit note / order-only) |
  |---|---|---|---|
  | `SOAPNOTE_START` | Start | pre-consult interview (`app-rn-step1`) once started | – |
  | `SOAPNOTE_PRECONSULT_INTERVIEW` | Pre-Consult (Interview) | `app-rn-step1` | Step 1 / 2 |
  | `SOAPNOTE_PRECONSULT_EDIT` | Pre-Consult (Editable) | `app-rn-step2` (Subjective/Objective form + "Pre-Consult Preview") | Step 2 / 2 |
  | `SOAPNOTE_PRECONSULT_COMPLETE` | Pre-Consult (Complete) | read-only pre-consult | – |
  | `SOAPNOTE_CONSULT_INTERVIEW` | Visit Note (Interview) | `app-np-step1` (questions / differential / exam / problem list dashboard + transcriber); order-only: `app-order-only-step1` | Step 1 / 4 · Step 1 / 3 |
  | `SOAPNOTE_CONSULT_MULTI_LLM_ASSESSMENT` | Visit Note (Multi-LLM Assessment) | `app-np-step1b` | Step 1B / 4 |
  | `SOAPNOTE_CONSULT_EDIT_SOA` | Visit Note (Editable) | `app-np-step2` (tabs incl. "Plan Instructions"; legacy) | Step 2 / 4 |
  | `SOAPNOTE_CONSULT_EDIT_SOAP` | Visit Note (Generation) | `app-np-step2` (full editor) | Step 3 / 4 · Step 2 / 3 |
  | `SOAPNOTE_CONSULT_PLAN_FINALIZED` | Visit Note (Plan Finalized) | `app-np-step2` + "Plan Finalized" badge/banner | Step 3 / 4 · Step 2 / 3 |
  | `SOAPNOTE_CONSULT_COMPLETE` | Completed | `app-np-step4` (Visit Summary PDF + Visit Note PDF) | Step 4 / 4 · Step 3 / 3 |
  | `SOAPNOTE_CLOSED` | Closed | `app-np-step4`, closed for editing | – |
  | `SOAPNOTE_CANCELLED` | Cancelled | read-only view | – |

- **Data shown — header row 1** (observed + code):
  - **Patient identity:** full name, ⓘ (opens the chart hover card), "<age> y · <sex initial>", an MR chip
    ("MR: `AAA-0000000`").
  - **Visit-type badge:** "Sick Visit" (amber) or "Well Visit" (green). In the interview step it is a dropdown that
    switches the type through the **Switch Visit Type** confirm; it can also show "Order Note", "Pre-Consultation"
    or "Consultation".
  - **Screenings badge:** clipboard icon plus the count of administered screenings. Its tone is the worst completed
    score colour, in the order green < yellow < orange < red-orange < red, and grey when there is none. Tooltip
    "Screenings".
  - **Read-only pill** (red), when read-only.
  - **Referral pill:** "Referred", or "Recommended for RPM".
  - **Vitals chips:** T, HR, RR, SpO2, BP (sys/dia), H (in), W (lb), BMI (kg/m²). Each shows its value, a unit and a
    trend arrow (▲/▼, or a double arrow for "Trending up fast" / "Trending down fast"). A chip turns red when the value
    is out of range (ranges come from `/resultable/objective`) and shows "–" when there is no value. Clicking a chip
    opens the vital trend popover.
- **Actions — header row 1, right** (labels exact; which ones appear depends on step, state and role):

  | Control | When shown | Does |
  |---|---|---|
  | ⚙ **Settings** | interview / pre-consult steps (`showAiSettingsButton`) | opens the settings drawer (part D) |
  | **Pre-Consult** | consult interview step | shows the pre-consult content (transcript/summary) |
  | **RPM** (with a dot when recommended) | visit notes | opens **Create RPM / CCM** (below); "Register RPM" |
  | **PHR** + ▾ | `PHR_ACCESS` | opens the PHR in a new tab; ▾ = PHR menu |
  | **Documents ▾** | editing / complete | previous visit and order notes |
  | ← (**Back to previous step**) | not in read-only, draft, addendum, step-locked or interview states | goes back one step (disabled when `backToTranscriptDisabled`) |
  | **Next →** | interview steps | runs the next AI generation step (part D) |
  | **Finalize** / **Finalize Plan** / **Finalize SOAP Note** / **Finalize Order Note** | editing steps, not read-only | label logic: not EDIT_SOAP → "Finalize"; EDIT_SOAP and not terminal → order-only "Finalize Order Note", V3 plan-finalize flow "Finalize Plan", else "Finalize SOAP Note" |
  | **Sign Visit Note** / **Sign & Close Visit Note** / **Re-Sign Visit Note** / **Re-Sign & Close Visit Note** / **Approve & Close** / **Close Visit Note** / **Close Order** | complete / closed / approval contexts | → `visit-note-workflow` (observed: "Re-Sign Visit Note" on a signed note for its HP) |
  | **Plan Finalized** badge | `CONSULT_PLAN_FINALIZED` | informational |
  | 📄 (PDF), ⬆ (Export to Master List), ✕ (Close) | completed view | open PDF, export note items to the PHR master lists, close the note |
  | ⋯ **More actions** menu | header | Screenings, Settings, Order PDFs, Export to Master List, Share patient telehealth link → Copy Link / Send Email / Send SMS |
  | Addendum controls | addendum mode | Start Addendum, Continue Addendum, Addendum history, Save addendum ("Saving…"), Cancel addendum ("Cancelling…"), "Close and return", "View full changes summary", "Local changes preview:", "Addendum in progress by another user" → `visit-note-workflow` |

- **Actions — header row 2:**
  - **Labs ▾** opens the chart-results popover.
  - **+ Screenings** opens the screenings dialog.
  - **Visit Summary** opens the Visit Summary PDF.
  - **Order PDFs** opens the plan's order PDFs (lab, imaging, referral).
  - 📌 pins or unpins the header.
  - **Interview timer** (interview steps): mm:ss.
- **States, banners and texts** *(from code)*:
  - "The plan has been finalized. The note stays editable until you finalize the visit."
  - "Visit Note is closed for editing" and "Order Note is closed for editing".
  - "Signed by <name>" and "Approved by <name>".
  - Loading: a full-page spinner while `loadingSoapNote` / `isResolvingDraft`.
  - Errors from the load path: "Error loading entity for edit:", "Error creating entity for edit:".
- **Rules** *(from code)*:
  - `readonlyMode` is true when the query param is `readonlyMode=true` or the user's session is read-only
    (`authService.isReadOnly`).
  - `isStepNavigationLocked` = read-only and the DB state is PLAN_FINALIZED.
  - `isFinalizeStep` = not read-only and (plan edit, or `PRECONSULT_EDIT`).
  - The page title is set from the facade (`pageTitle`).
  - The include-screening toggle shows only for sick visit notes outside the pre-consult states. It is disabled while
    an AI step call is loading or while it is persisting.
  - The HPI mode toggle shows only for sick visit notes outside the pre-consult states.
  - The screening management is locked in closed/terminal states.
  - Default AI settings on load (from code): model **Intermediate 2**, Reasoning off, include-findings off, multi-model
    reasoning hidden. The multi-model set has four model keys (two from one vendor, one each from two other vendors;
    names withheld).
- **UX notes:**
  - The header is very dense: 8 vitals chips, 4–6 buttons and 3 badges. Row 2 hides useful actions (Visit Summary,
    Order PDFs, Labs) behind a hover.
  - The finalize/sign button changes label across seven variants.
  - Immersive mode hides the global nav, but the messaging bubble still covers the bottom-right of the form.
  - There is no visible save indicator in the header, so autosave is silent (see "Autosave" below).
  - The back arrow has no label.
- **Kit mapping:**

  | Piece | Kit element |
  |---|---|
  | header | `pageHeader` (split variant) + **NEW: patientBanner** |
  | vitals chips | **NEW: vitalChipStrip** |
  | badges | `status` |
  | step body | `steps` + **NEW: stepHost** |
  | progress label | `steps` (compact "Step n / N") |
  | actions | buttons + menu |
  | docks | **NEW: dockBar** |
  | settings | `dialog` (side sheet) |

  - in-progress, provider: 
  - interview step: 
  - completed view: 
  - MA read-only: 
  - MA pre-consult: 

## Patient chart hover card (`app-soap-note-patient-chart-hover`)

- **Route / entry:** hover the patient line in the header (opens after a short delay), or click ⓘ.
- **Roles:** all who can open the note.
- **Purpose:** a quick chart summary without leaving the note.
- **Data shown (observed):**
  - the header line: name, "<age>y · <sex> · DOB: <MM/DD/YYYY> · MR: <MRN>";
  - **RACE**, **ETHNICITY**, **LANGUAGES** (comma lists, "None" if empty);
  - **MASTER PROBLEM LIST** (name + ICD-10);
  - **MASTER ALLERGIES** (substance + reaction);
  - **MASTER MEDICATIONS** (name, then dose, form, frequency type and instruction, e.g. "1, Tablet, Scheduled, After
    Dinner"; "No current medications" when empty).

  Long values are truncated with "...". The data comes from the chart snapshot (`GET /soap-note/:id/chart-snapshot`).
- **UX notes:** a long medication list makes the card very tall; it has no counts, grouping or "show all".
- **Kit mapping:** popover + `facts` + **NEW: chartSummaryCard**.

## Vital trend popover ("<VITAL> MONITOR")

- **Route / entry:** click any vital chip in the header (observed for Temperature).
- **Data shown (observed):** title "<VITAL> MONITOR"; a "HISTORICAL" column and a "CURRENT" value ("98.4 °F — Current
  visit"); "PREVIOUS" ("<value> — Previous visit"); period toggles **7D / 30D / 90D**; a chart titled "<Vital> trend";
  the caption "Last 90d"; the footnote "Historical vitals from patient record"; **Close**. Data:
  `GET /soap-note/vitals-trend`, `/patients/blood-pressure/:id`, `/patients/body-temperature/:id`. The full trend
  dialog (`app-vital-trend-dialog`) is described in Part A.
- **Kit mapping:** popover + `chart` (line) + `tabs` (segmented 7D/30D/90D) + `facts`.

## Chart results info ("Labs ▾", `app-soap-note-chart-results-info`)

- **Route / entry:** header row 2, "Labs ▾".
- **Purpose:** shows which chart results (labs, imaging, procedures) the AI will read.
- **Data shown (observed):**
  - the explainer "Lab, imaging and procedure readings from the 12 months up to the visit date, newest first — the
    assessment reads all of them; plan prompts read the latest reading per test.";
  - the empty state "No results in the last 12 months — the AI sees no chart results.";
  - the code adds a "Labs | orders | readings sent to the AI assessment" header and the list of readings.
- **Kit mapping:** popover + `dataTable` (compact) + `emptyState`.

## PHR menu (`app-soap-note-phr-menu`)

- **Route / entry:** header "PHR" split button ▾. The main part opens the PHR in a new tab (`PHR_ACCESS`).
- **Data shown / actions (observed):**
  - **Open PHR**, **Import from PHR**;
  - a "Quick links" section: **Visit & Order Notes**, **Orders**, **Master Lists ›**, **Documents**;
  - the Master Lists submenu (from code): Master ICD-10 List, Master Medications, Master Vaccinations, Master Allergy
    List, Master Past Medical History, Master Surgical History, Master Family History, Master Social History;
  - code tab labels: Diagnoses, Medications, Vaccinations, Allergies, Family Hx, Social Hx;
  - aria label "PHR menu".

  "Import from PHR" opens the master-list import dialog (Part A, "Import into visit note").
- **Kit mapping:** split button + menu with submenu (**NEW: splitButtonMenu**).

## Documents menu (`app-soap-note-documents-menu`)

- **Route / entry:** header "Documents ▾" (hover to load).
- **Data shown (observed):** the heading "PREVIOUS VISIT NOTES" and a list of rows of `MM/DD/YYYY` + "Visit note"
  (newest first; 3 in the sample). The code also has an "Order notes" group ("Order note" rows), "No date", the
  loading state "Loading documents…", the error state "Could not load documents. Hover again to retry.", the empty
  state "No documents yet", and the tooltip "Documents previous visit notes and order notes".
- **Actions:** a row opens that note's PDF in the document viewer *(from code)*.
- **UX notes:** errors are recovered by hovering again, so the retry is hidden; there is no search or filter.
- **Kit mapping:** menu + list + `emptyState`.

## Screenings to administer (header dialog)

- **Route / entry:** the screenings count badge or "+ Screenings" (observed; both open the same dialog).
- **Fields (observed):** title "Screenings to administer today"; subtitle "Checked screenings are administered for this
  visit. Unchecking one removes it."; a checklist with an "Administered" tag on checked items:
  - Depression Screening (PHQ-9)
  - Anxiety Screening (GAD-7)
  - Unhealthy Alcohol Use Screening (AUDIT-C)
  - Health-Related Social Needs Screening (HRSN)
  - Activities of Daily Living (ADL) Assessment (Katz ADL)
  - Difficulty Walking or Climbing Stairs Assessment (WG-WALK)
  - Physical Activity Screening (PAVS)

  Buttons: **Cancel** and **Continue**. Each checked screening becomes a form tab (e.g. "Depression Screening").
  The screening rules and decisions are in Part C ("Screenings in the note").
- **Kit mapping:** `dialog` + `multiple` (checklist).

## Create RPM / CCM dialog (header "RPM")

- **Route / entry:** header "RPM" (a dot marks the patient as "Recommended for RPM").
- **Fields (observed):**
  - **Program selection**: RPM / CCM (toggle).
  - **ICD-10 codes (from latest visit note)**: a checklist grouped by list (e.g. "Problem List") showing
    "<name>(<code>)". Hint: "Select at least one ICD-10 code from differential diagnoses, problem list, or Z-codes."

  Buttons: **Cancel** and **Create** (the create action belongs to the RPM module; options come from
  `GET /rpm/register-patient/diagnosis-options`).
- **Rules:** at least one ICD-10 code is required.
- **Kit mapping:** `dialog` + `choice` (pills) + `multiple`.

## Settings drawer (live check)

Observed in the interview step and the MA pre-consult step:
- **"AI Behavior"**:
  - **LLM Model** "Select the AI model for generation", with options Fast, Basic, Intermediate 1, Intermediate 2,
    Intermediate 3, Advanced, Advanced 2, Advanced 3, and Fusion (Fusion only in interview steps). Default
    Intermediate 2.
  - **Reasoning** "Show AI reasoning steps" (switch, off).
  - **Auto Questions** "Automatically suggest questions" (off).
  - **Auto Assessment** "Auto-update differential diagnosis" (off).
  - **Auto Verification** "Check diagnosis codes against the ICD-10 database" (on).
- **"Visit note (SOAP)"** — "Settings for this visit note — HPI layout and preventive screening.":
  - **HPI layout** "Multiple fields = Multiple HPI fields. Single field = one HPI Details narrative." (segmented:
    Multiple fields / Single field);
  - **Include screening** "Generate preventive screenings on sick visits" (switch).

In the MA's pre-consult step only the LLM Model list shows, without Fusion. Full mechanics are in Part D.

## Form panel (`app-soap-note-form-layout` + `app-soap-note-form-interface`)

- **Route / entry:** editing steps (`rn-step2`, `np-step2`).
- **Purpose:** the multi-section editor for the S/O/A/P content.
- **Layout (observed):**
  - a **tab strip** with icons: 👤 Subjective, 🩺 Objective, Assessment & Plan, Info, Investigate, then one tab per
    administered screening ("Depression Screening", "Anxiety Screening", "Unhealthy Alcohol Use Screening", …); the
    strip scrolls horizontally when it overflows (labels get clipped, e.g. "Investig…");
  - **View All** (dark pill), which lists all sections on one scroll;
  - 👁 (show or hide the preview panel) and ⇕ (collapse all cards);
  - below the strip, a row of **section chips** (scroll-spy pills): a green dot means the section has content, and the
    active one is filled blue;
  - section cards below the chips;
  - a **draggable splitter** between form and preview (`formPercent`);
  - a **"Drop to delete"** zone that appears while dragging a card.
- **Tabs by state** *(from code, `getSoapNoteFormTabs`; confirmed live)*:

  | State | Tabs | Default tab |
  |---|---|---|
  | `PRECONSULT_INTERVIEW` / `PRECONSULT_EDIT` | Subjective, Objective | Subjective |
  | `CONSULT_EDIT_SOA` | Subjective, Objective, Assessment & Plan, Plan Instructions | Assessment & Plan |
  | `CONSULT_EDIT_SOAP` / `PLAN_FINALIZED` (order-only) | Plan | Plan |
  | `CONSULT_EDIT_SOAP` / `PLAN_FINALIZED` (visit note) | Subjective, Objective, Assessment & Plan, Info, Investigate (+ screening tabs) | Assessment & Plan |
  | other | same five | Subjective |

- **Section chips (observed):**
  - **Subjective (sick consult):** Chief Complaint, HPI, Past Medical, Surgical, Medications, Allergies, Screenings,
    Vaccinations, Female Health, Family Hx, Social Hx, ROS, Comments.
  - **Subjective (MA pre-consult):** Patient Summary, Past Medical, Surgical, Medications, Allergies, Screenings,
    Vaccinations, Family Hx, Social Hx, Comments.
  - **Objective:** Physical Exam, Vitals, Repeated BP, Lab / Imaging, Comments.
  - **A&P — A&P sub-tab:** Unlinked, Differentials, Problem List, Z Codes, Immediate Actions, Education, Follow Up,
    Comments.
  - **A&P — Plan sub-tab:** Immediate Actions, Medications, Labs, Imaging, Procedures, Referrals, Vaccinations,
    Education, Follow Up, Comments.
- **Behaviour** *(from code)*:
  - The chips scroll to `[data-soap-section=…]` and the active chip follows the scroll (IntersectionObserver, rootMargin
    "−45%").
  - Typing in a field scrolls the preview to the same field (`scrollToPreviewField`).
  - Dragging a record card onto "Drop to delete" deletes it after a 10 s undo window (Part B).
  - Error toasts: "Could not regenerate medications", "Failed to regenerate medications. Please try again.",
    "No alternative medications were found for this medication.", "Failed to generate alternative medications. Please
    try again." (Part C).
- **Read-only (observed, MA/SA):**
  - Records render as **summary lines** (e.g. a medication as one line "Oral • Custom • With Meals • Continue • SP •
    <instruction>"), not forms.
  - The add/favourite buttons are greyed out, and Link, Bulk delete, + Diagnosis and Med Safety are hidden.
  - "Generate Citations" is disabled.
  - Lab rows show status pills such as "Awaiting".
- **UX notes:**
  - Two navigation levels (tabs + chips), plus sub-tabs inside A&P (Plan / A&P), make three levels.
  - The screening tabs crowd the strip.
  - "View All" means "one long scroll", which is unclear.
  - The splitter state is not remembered *(from code: no persistence found)*.
- **Kit mapping:**

  | Piece | Kit element |
  |---|---|
  | tab strip | `tabs` (underline + icons, overflow scroll) |
  | chips | **NEW: sectionNavPills** (scroll-spy) |
  | cards | `card` + `field` |
  | splitter | **NEW: resizableSplit** |
  | drop-to-delete | **NEW: dragDeleteZone** (or replace with a delete + undo toast) |.

## Info tab (`app-soap-note-info-tab`)

- **Route / entry:** form tab "Info" (visit notes, consult editing states).
- **Roles:** HP edits; read-only for others.
- **Layout (observed):**
  - Card "Patient Information": Patient Name, Date of Birth, Gender, Phone, Email, MR No, read-only in two columns.
  - Card "Visit Details": the button **✨ Update Visit Note Summary** and the **Visit Summary** textarea (AI-generated
    narrative, editable).
- **Fields** *(from code)*:

  | Field | Control | Required | Notes |
  |---|---|---|---|
  | Visit Note Date Time | date-time | ✓ ("Visit Note Date Time *") | sets `noteDateTime` / `noteDateInt` |
  | Visit Summary | textarea | – | `visitSummary`; autosaves |
  | Visit Note PDF URL / Visit Summary PDF URL | read-only links | – | open via `/reports/get-file?url=` |

- **Actions:**
  - **Update Visit Note Summary** regenerates the summary with AI (shows "Updating visit summary...") and then
    regenerates the summary PDF (`GET /reports/get-<app>-soap-report/:id`) *(from code)*.
  - Saving toasts: "Updated <field>:", "Error updating <field>:".
- **UX notes:** it repeats the patient demographics shown in the header; the date-time field is not visible in the
  observed layout.
- **Kit mapping:** `facts` + `field` (long text) + an AI action button (**NEW: aiActionButton**).

## Preview panel (`soap-note-preview` + `app-soap-preview-document-host`)

- **Route / entry:** right pane of the editing steps. 👁 in the form panel hides or shows it.
- **Tabs (observed):**
  - consult states: **Preview | CPT | Pre-consult | Consult**, plus **Generate Citations** (it shows "Generating…"
    while running, is disabled in read-only, and appears only on the plan-edit step of visit notes);
  - pre-consult states: **Preview | Pre-consult**.
- **Preview tab (observed):**
  - the title "Visit Note Preview" (or "Pre-Consult Preview");
  - a patient block: Patient Name, Date of Birth, Gender, Phone, Email, MR No;
  - **Visit Summary**, with the banner "Patient is here for a well visit." on well visits;
  - a **Subjective** section (Chief Complaint, HPI as a bullet list Onset/Location/Duration/…, Past Medical History
    numbered, …);
  - an **Objective** section (Physical Examination bullets per system, vitals …);
  - an **Assessment & Plan** section (or Assessment + Plan).

  The section in focus is highlighted in yellow, and the preview follows the form scroll. Citation markers
  (`ap-citation-markers`) sit next to plan and assessment items (Part D).
- **CPT tab (observed):**
  - a header with a visit-type badge (e.g. "ESTABLISHED"), the big code (e.g. "99214") and "CURRENT CPT CODE";
  - "Linked Diagnoses" with a count badge and ICD code chips;
  - a toggle **Complexity-Based** ("AI-powered clinical analysis") vs **Time-Based** ("Duration with patient");
  - **Select Complexity** (select, e.g. "Moderate Complexity");
  - **AI Recommendation** with **Recompute with Single LLM** and **Compute with Multi LLM**;
  - a result card: code + level pill ("MODERATE") + text ("Established patient, moderate complexity").

  Details and rules are in Part B (E/M coding).
- **Pre-consult / Consult tabs:** the interview transcripts and summaries (`preConsultDialog` / `consultDialog`; see
  Part D).
- **Document viewer (`app-soap-preview-document-host`)** *(from code)*:
  - It opens Visit Summary, Order PDFs and Documents-menu items as a 95vw × 95vh dialog with a PDF iframe
    (`#toolbar=0&navpanes=0&view=FitH`).
  - Toolbar: **Download**, **Print**, **Open in new tab**, **Full screen / Exit full screen**, **Email to patient**,
    **Close document**.
  - States: "Loading…", "Unable to load document", "No document available".
  - When the visit summary is missing it first generates it (`GET /reports/get-<app>-soap-report/:id`).
  - It also holds the "Well Visit CPT Code Rules — Age-based selection criteria for preventive medicine services"
    (New Patient / Established Patient tables).
- **UX notes:**
  - The preview duplicates the whole form.
  - Patient PII sits at the top of every preview.
  - "Generate Citations" sits in the tab bar like a tab.
  - The CPT tab mixes coding with preview tabs.
- **Kit mapping:** `tabs` (pills on a dark bar) + **NEW: documentPreview** (read-only rendering of the note with
  focus sync) + **NEW: pdfViewerDialog** + `meter`/`card` for the CPT card.

## Completed note view (`app-np-step4`)

- **Route / entry:** a note in `CONSULT_COMPLETE` / `CLOSED` (observed from Completed visit notes → View Visit Note).
- **Layout (observed):**
  - The global top bar is visible.
  - The header: patient line; vitals chips (all "–" here); PHR ▾; 📄; ⬆ (Export to Master List); **Re-Sign Visit
    Note** (green); ←; ✕.
  - The body shows two PDF panels side by side:
    - **Visit Summary PDF**: Regenerate, Full Mode, Download, Send Email;
    - **Visit Note PDF**: Regenerate, Full Mode, Download.

    Each panel is an embedded PDF viewer with a page thumbnail rail, page count, zoom %, rotate, draw, undo/redo,
    download, print and more.
  - The finalize mode chooser offers **Default Mode / Narration Mode**: a narration PDF uses
    `/reports/get-<app>-soap-narration-report/:id`.
- **States (observed):** on load the **"Import from Master Lists"** dialog opened by itself ("Select the items you want
  to import. From master lists — Subjective"; buttons Cancel / **Import (0)**; it shows "Loading master list data..."
  while loading). The same auto-open happened on a `PLAN_FINALIZED` note. It is described in Part A, "Import into
  visit note".
- **API:** `GET /reports/get-<app>-soap-report/:id` (generates a missing visit-summary PDF), the narration report, and
  `/reports/get-file?url=`. Missing PDFs for a closed note are generated on open (`generateMissingPdfsForClosedNote`)
  *(from code)*.
- **UX notes:**
  - An unasked-for import dialog pops over a signed note.
  - Two heavy PDF viewers sit side by side.
  - "Regenerate" on a signed document is risky.
- **Kit mapping:** **NEW: pdfViewer** ×2 + `pageHeader`.

## Switch Visit Type and finalize-mode dialogs

- **Switch Visit Type** (confirm; from the visit-type badge ▾ in the interview step) *(from code)*:
  - to Sick: "Switching to Sick Visit will replace the Chief Complaint and Preventive Care Screenings will be
    reevaluated. Do you want to continue?";
  - to Well: "Switching to Well Visit will replace Chief Complaint, and Preventive Care Screenings will be
    reevaluated. Do you want to continue?".

  Buttons **Yes, Continue** / **Cancel**. API: `PATCH /soap-note/:id/switch-visit-type {consultSubType}`. Errors:
  "Failed to update visit type. Please try again.", "Cannot change visit type Visit note ID is missing".
- **Finalize mode chooser** *(from code)*: "Select Mode:" **Default Mode** / **Narration Mode** (narration = a prose PDF
  generated from `soapNarration`). The finalize pipeline, its gates and dialogs are in Part D ("Step navigation"), and
  the ICD-10 gates in Part B.
- **Kit mapping:** `dialog` (confirm) + `choice`.

## Role × state matrix (live observations + permissions)

| Role (session) | Relevant permissions | In-progress HP note (EDIT_SOAP) | Pre-consult note | Signed note |
|---|---|---|---|---|
| HP (provider) | `SOAPNOTE_EDIT_PROVIDER_FIELDS`, `SOAPNOTE_SIGN_RECORD`, `SOAPNOTE_START_ADDENDUM`, `SERVICEINSTANCE_ACTION_CONSULT`/`PRE_CONSULT`/`VIEW_SOAP_NOTE`, `EDIT_ORDER_ONLY_NOTE`, `ORDERNOTE_CREATE_RECORD`, `PHR_ACCESS` | **Consult** → full editor (Finalize, Link, Bulk delete, + Diagnosis, Add order, Med Safety, favourites ★) | Pre-Consult refused once the consult has started (observed error) | View → PDFs + **Re-Sign Visit Note**; Import dialog auto-opens |
| MA (nurse) | `SERVICEINSTANCE_ACTION_PRE_CONSULT`, `SERVICEINSTANCE_ACTION_VIEW_SOAP_NOTE`, `SOAPNOTE_READ_RECORD`, `SOAPNOTE_READ_ALL_COMPLETED`, `PHR_MASTER_LIST_WRITE`; **no** `SOAPNOTE_EDIT_PROVIDER_FIELDS`, **no** CONSULT | **View Visit Note** only → `readonlyMode=true`, "Read-only" pill, summaries, adds disabled | **Pre-Consult** → `rn-step2` editable (Patient Summary*, histories, meds, allergies; ⚙ settings; Finalize) | read-only list access (`SOAPNOTE_READ_ALL_COMPLETED`) |
| SA | `SUPER_ADMIN`, `VIEW_SOAP_NOTE*`, `SOAPNOTESTATETRANSITION_*` | **View Visit Note** → read-only (no bypass on someone else's note) | – | View |
| RC | `SERVICEINSTANCE_ACTION_VIEW_SOAP_NOTE`, `SOAPNOTE_READ_ALL_COMPLETED` | not verified live; expected read-only like the MA | – | – |

## Autosave, background calls and drafts (whole editor)

- **Per-field autosave** (Parts A and C):
  - Each field saves 3 s after the last keystroke, or immediately on blur. Only the changed key is sent
    (`PATCH /subjective/:id`, `/objective/:id`, `/assessment/…`, `/plan/:planId`, and the per-record endpoints).
  - A record row is created 150 ms after its required fields are filled and focus leaves the row.
  - There is no explicit Save button. `pendingWrites.isBusy` blocks the draft "Finalize Plan" (its tooltip changes
    while writes are pending).
- **Addendum mode:** a request interceptor fakes the note-content writes and saves the whole note as a snapshot
  instead (Part A; → `visit-note-workflow`).
- **Automatic background calls observed (all blocked by the guard):**
  - every open: `PATCH visit-workflow-state` and `POST spellcheck` (9 each across the runs);
  - the Investigate tab: `POST investigative-flowchart`;
  - the MA's pre-consult open: `GET /soap-note/import-vitals-data?patientId&currentSoapNoteId`, which auto-imports the
    previous vitals;
  - the consult interview step: `POST /transcription-new/api/logs/session` (transcriber session log);
  - opening an overlay while a medication card had focus: `PATCH /medication/:id` (autosave on blur). *From code:* the quiet medication-safety check runs 5 s after
  the medication list changes (`POST /soap-note/:id/check-medication-safety`, streamed); automatic ICD-10 verification
  runs 5 s after the AI assessment.
- **AI drafts:** a note can carry an `activeDraftSection` (e.g. `PLAN`). It is reviewed with keep/clear ticks, a draft
  banner ("Untick anything you do not want, then finalize. That saves the draft and marks the plan final in one step."
  — primary **Finalize Plan**, busy "Finalizing…") and per-field and per-group toggles (Part D).
- **UX notes:**
  - Saving is invisible and has no error recovery UI beyond toasts.
  - Several AI calls fire just from opening a tab, which costs money and time and has side effects.
  - The design should show a save status ("Saved · 2 s ago"), an offline queue, and make AI generation explicit.

## Note-time breakdown (dashboard widget, not in the editor)

`app-soap-note-time-breakdown` belongs to the stats dashboard (`/dashboard/stat-dashboard`, `VIEW_DASHBOARD`). It is a
monthly chart of the minutes spent per note in **Pre-consult** and **Consult** ("Time (minutes)", durations as "1h 5m",
"5m 3s", "12s"), with state transitions labelled "<from> → Signed". Its data comes from the note's
`preConsultInterviewDurationMs` / `consultInterviewDurationMs`. The `dashboards-reports` section documents it.

## Part A — Subjective, Objective and patient-reported history — part overview

> Everything here is *(from code)* unless marked otherwise: it was read from the minified bundle
> (chunks OCRRVPYL — forms; NPXJ4QQN — field configs, record-grid engine, previews; XCOYHEMC — note shell,
> import dialog, ask-questions; CPBM4SUY — option lists; SYPPJBYU — enums; WTM7KFR7 — vital trend; 57L4X5VD —
> global settings). No browser was used for this part. Field keys are the API keys.

Shared mechanics used by every Subjective/Objective field (read once, applies everywhere below):

- **Autosave, per field.** Typing calls `onFieldChange` → value is put on the in-memory note, the preview panel is
  scrolled to the field (`scrollToPreviewField {section, fieldKey}`), and a **3-second debounce** timer (global
  setting `debounceTimeout = 3000` ms) fires `PATCH /subjective/:subjectiveId` (or `PATCH /objective/:objectiveId`)
  with **only that key** (`{ [field]: value }`). **Blur saves immediately** (cancels the timer). A save is skipped
  when the value did not really change (strings are trimmed and "" = null before comparing). After each successful
  save the shell is told (`fieldChanged`) so the preview, completion badges and section-nav dots refresh.
- **Bulk saves** (ROS "set all", ROS main checkbox, physical-exam "Set all to normal", pregnancy pairs) send one
  PATCH with several keys, only the ones that changed (`updateFields`).
- **Retry/revert hooks**: both forms expose `retryOnSave` / `revertOnSave` for the shell's pending-writes queue: a
  failed field edit can be re-sent or the old value put back (keys starting with `__bulkFieldEdit__` are bulk).
- **List sections** (histories, medications, allergies, screenings, vaccinations, BP readings) are rows saved
  through their own REST resources (`POST/PATCH/DELETE /<resource>`, `PATCH /<resource>/order` for drag-reorder),
  each row linked to the note's `subjectiveId` (or `objectiveId`). See "Record grid engine" below.
- **Addendum mode** (amending a signed note — visit-note-workflow part): a global HTTP interceptor short-circuits
  every POST/PATCH/DELETE to the note-content resources (`/soap-note, /subjective, /objective, /assessment, /plan,
  /medication, /allergy, /diagnosis, /lab-order, /imaging-order, /procedure-order, /referral-order,
  /vaccination-order, /vaccination, /social-history, /past-medical-history, /screening, /surgical-history,
  /family-history, /finding, /order/confirm-orderables`): it answers with a fake success (POSTs get a temporary id
  `addendum-temp-…`) and raises a "blocked save" signal; the shell then saves the whole edited note as the active
  addendum snapshot (`POST /soap-note/:id/addendum/active-snapshot`, debounced, one in flight). AI/search calls
  (CPT, complexity, medication safety, clinical-item search, flowcharts, billable checks, preview-only order prep)
  pass through. So every autosave described below becomes a snapshot save while an addendum is open.
- **Read-only**: every control is disabled when the form gets `readOnlyMode=true` from the shell (closed/terminal
  note, approval mode, user without edit rights — decided by the shell's `canManualEdit`/`isReadOnly`; see the
  shell part). Users with the strict permission `AUDIT_READ_ONLY_ACCESS` (`authService.isReadOnly`) additionally get
  the master-list **Export** buttons disabled (they stay visible: `allowInReadonly`).
- **Draft mode** (AI-generated draft waiting for review — owned by the shell's draft manager): many fields show an
  `app-draft-field-toggle` checkbox and sections an `app-draft-group-toggle`; list sections show a per-row
  selection column. Unticked items are excluded when the draft is applied. See "Draft toggles" below.
- **Spelling**: both forms run a spell-checker on focused inputs; misspelled words are highlighted and a
  "Spelling Suggestions" popover offers replacements (see "Spelling suggestions popover").
- **Focus & blink**: the preview panel / section nav can ask the form to focus a field; the field's panel is
  expanded, focused and flashed (blue border animation, 1.2 s).

## Subjective tab (`app-subjective-form-interface`)

- **Route / entry:** inside the note editor `/dashboard/visit-note`, tab "Subjective" (tabs per state are set by
  the shell: pre-consult → Subjective, Objective; consult → Subjective, Objective, Assessment & Plan, …). Also scrolled
  to from the preview panel and the section nav.
- **Roles:** see the table above; nothing in the form is permission-gated except via `readOnlyMode` and
  `AUDIT_READ_ONLY_ACCESS` (Export buttons disabled).
- **Purpose:** the patient's story and history for this visit: chief complaint (or the RN's patient summary), HPI,
  past history lists, current medications, allergies, screenings, previous vaccinations, female health, family and
  social history, ROS and free comments.
- **Layout (top → bottom):**
  1. Sticky **section nav** (`app-soap-section-nav`, shell part) with one chip per visible section, each with a
     "has data" state (`content` / `empty` / `no-known` for lists flagged "No known …").
  2. One **card per section** (white card, coloured accent bar, round icon, title, optional header buttons), in
     this order and visibility:

| # | Section (nav label) | Card title | Icon | Shown when |
|---|---|---|---|---|
| 1 | Chief Complaint | Chief Complaint | priority_high | state is **not** pre-consult (PRECONSULT_INTERVIEW / PRECONSULT_EDIT) |
| 2 | Patient Summary | Patient Summary | priority_high | state **is** pre-consult (RN step) |
| 3 | HPI | History of Present Illness (HPI) | history | not pre-consult |
| 4 | Past Medical | Past Medical History | medical_information | always (config present) |
| 5 | Surgical | Surgical History | local_hospital | always |
| 6 | Medications | Current Medications | medication | always |
| 7 | Allergies | Allergies | warning | always |
| 8 | Screenings | Screenings | monitor_heart | always |
| 9 | Vaccinations | Previous Vaccinations | vaccines | always |
| 10 | Female Health | Female Health | female | patient gender = FEMALE |
| 11 | Family Hx | Family History | family_restroom | always |
| 12 | Social Hx | Social History | people | always |
| 13 | ROS | Review of Systems (ROS) | checklist | not pre-consult, **or** global setting `includeROSInPreConsult` (default false) |
| 14 | Comments | Additional Comments | comment | always |

  3. Floating "Spelling Suggestions" popover when the focused field has typos.
- **Data shown / Fields (scalar fields):**

| Label | Control | Req. | Validation / rules | Default | Shown when |
|---|---|---|---|---|---|
| Chief Complaint (`chiefComplaint`) | single-line text, placeholder "Chief Complaint" | marked `required` in HTML but **not enforced** (`requiredFields.chiefComplaint = false`) | via field-validation service: a required field that is cleared is restored with a toast "`<Label>` is a required field and cannot be null" (only when required=true) | — | not pre-consult |
| Patient Summary (`patientSummary`) | textarea 4 rows, placeholder "Patient Summary" | HTML `required`, not enforced | — | — | pre-consult only |
| HPI fields | see HPI block | — | — | — | — |
| Last Menstrual Period Details (`lmpDetails`) | expandable text (1 row), placeholder "e.g. about 10 days ago" | no | — | — | female |
| Pregnancy Status → Value (`pregnancyStatus`) | select: "—", Not pregnant, Pregnant | no | — | — | female |
| Pregnancy Status → Confirmation date (`pregnancyStatusEffective`) | date (yyyy-mm-dd), tooltip "Date a test or assessment confirmed this status. Leave blank if it is not known." | no | only accepted when a status is chosen; invalid strings → null | — | female |
| Pregnancy Intent (`pregnancyIntent`) | select: "—", Intends pregnancy, Does not intend pregnancy, Unsure | no | when set, `pregnancyIntentEffective` is stamped with the visit date (`visitDateInt`/`noteDateInt`) | — | female |
| Additional Comments (`comments`) | textarea 6 rows | no | — | — | always |

- **Actions:** per-section header buttons (Import / Export / Verify / "No known …" checkboxes) — see "History list
  sections". HPI mode switch — see HPI. Draft toggles on fields in draft mode.
- **States:** read-only → all inputs disabled; draft mode → per-field "keep" checkboxes, unticked fields shown struck
  /dimmed (`draft-section--cleared`), ROS read-only while unticked; pregnancy saves are serialised (a second change
  while one is in flight is queued; a failed save rolls the pair back to the last saved value).
- **API:** `PATCH /subjective/:subjectiveId` `{field: value}` (autosave); list rows via their resources (below);
  lookups: `GET /screening-type`, `GET /social-history-type`, `GET /vaccination-type` (cached, "all" pages; vaccination
  types carry `cvxCodes[]`).
- **Rules:**
  - The section-nav state per section: `content` if the field/list has data, `no-known` if the list's "No known"
    flag is set, else `empty`.
  - Female Health visible only when `soapNote.patient.user.gender` = `FEMALE`.
  - Subjective payload keys (full list): `chiefComplaint, patientSummary, reasonForVisit, hpiOnset, hpiLocation,
    hpiDuration, hpiCharacter, hpiAggravating, hpiRelieving, hpiTiming, hpiSeverity, hpiRadiation,
    hpiAssociatedSymptoms, hpiPastEpisodes, hpiDetails, hpiWell, ros<System>AbnormalDetails ×12,
    ros<System>NormalDetails ×12` plus every ROS item boolean and `…Details`, `lmpDetails, pregnancyStatus,
    pregnancyStatusEffective, pregnancyIntent, pregnancyIntentEffective, comments`, and the "No known" flags
    (`isNoKnownAllergy, isNoKnownDrugAllergy, isNoKnownCurrentMedication, isNoKnownPastMedicalHistory,
    isNoKnownSurgicalHistory, isNoKnownFamilyHistory, isNoKnownSocialHistory, isNoKnownScreening,
    isNoKnownPreviousVaccination`).
- **UX notes:** 14 stacked cards on one long scroll; the "required" chief complaint is not actually required; the
  RN sees "Patient Summary" but the provider sees "Chief Complaint" for the same slot (two different fields); every
  card has hover-lift animations and gradients (visual noise); there is no per-section "saved" indicator — autosave
  is silent except through the shell; 3 s debounce means fast tab-switching can lose the last keystrokes unless the
  field blurs (blur saves).
- **Kit mapping:** tab container → `tabs`; section nav → **NEW: sectionNav** (sticky chip rail with has-data dots
  that scroll-spies a long form); section cards → `card` (header slot + actions) or `accordion` items; text inputs →
  `field`; selects → `field` (enum as select) / `choice`; date → `field` (date); history lists → **NEW: recordGrid**
  (see engine); spelling popover → **NEW: spellCheckPopover**.

### HPI block (`app-hpi`) and HPI mode switch (`app-hpi-mode-switch`)

- **Route / entry:** Subjective → "History of Present Illness (HPI)" card (hidden in pre-consult states).
- **Purpose:** the history of the present illness in one of three shapes.
- **Layout:** card header with title, a draft *group* toggle ("the HPI") and, on the right, the **mode switch**
  segmented control "Multiple fields | Single field" (only for sick visits that have a note id); body = fields.
- **Fields:**

| Mode (when) | Label | Control | Notes |
|---|---|---|---|
| Well visit (`consultSubType = WELL_VISIT`) | HPI (`hpiWell`) | textarea 3 rows, placeholder "Interval history since last visit (e.g., health status, chronic conditions, new concerns)" | no mode switch |
| Sick visit, `hpiMode = SINGLE_FIELD` | HPI Details (`hpiDetails`) | textarea 4 rows, placeholder "History of present illness" | storytelling |
| Sick visit, multiple fields (default, `MULTIPLE_FIELDS`) | Onset · Location · Duration · Character · Aggravating · Relieving · Timing · Severity · Radiation · Associated Symptoms · PastEpisodes (`hpiOnset … hpiPastEpisodes`) | 11 single-line inputs (placeholder = label) in a 2/3/5-column grid | "OLDCARTS" |
| … same | Details (`hpiDetails`) | textarea spanning the row | — |

- **Mode switch:** radiogroup, aria-label "HPI layout"; option tooltips "Separate OLDCARTS fields (onset, location,
  duration, …)" and "One storytelling HPI Details field". Disabled while read-only, while the note is loading, or
  while a mode change is being saved.
- **HPI mode change dialog** (when the current HPI has any text):
  - Title "Switch to single-field HPI?" / "Switch to multiple HPI fields?"; message "This will clear all HPI fields.
    You can instead fill HPI Details from the other fields using AI." / "…fill the HPI fields from HPI Details using
    AI."; buttons **Cancel**, **Clear and switch** (red, third button), **Fill Details with AI** / **Fill HPI fields
    with AI** (primary); warning icon; not closable by backdrop.
  - Cancel → nothing changes. Clear and switch → `PATCH /subjective/:id` with all 12 HPI keys = null, then
    `PATCH /soap-note/:id {hpiMode}`. AI → `POST /soap-note/:id/hpi-mode-transform {direction: TO_SINGLE|TO_MULTIPLE,
    llmModel}` behind the AI progress overlay "Transforming HPI..." (~20 s estimate, cancellable); the response
    carries the new `hpiMode` and `subjective`; failure toast "Failed to transform HPI with AI".
  - When the HPI is empty the mode is just saved (`PATCH /soap-note/:id {hpiMode}`); failure toast "Failed to update
    HPI mode"; clear failure "Failed to clear HPI fields" (network error / HTTP status appended).
- **Rules:** `hpiMode` lives on the **note** (`SINGLE_FIELD` | `MULTIPLE_FIELDS`), the HPI text on the subjective
  record. The shell also shows an HPI-mode toggle in its own header for visit notes (shell part).
- **UX notes:** destructive "Clear and switch" is the only non-AI way to change layout; label "PastEpisodes" has no
  space; Details field appears in both modes with different labels.
- **Kit mapping:** mode switch → `choice` (segmented); fields → `field`; dialog → `dialog` with 3 actions; AI progress
  → **NEW: aiProgressOverlay** (shared with forks B–D).

### Review of Systems (`app-ros`)

- **Route / entry:** Subjective → "Review of Systems (ROS)" (draft *field* toggle "ROS" always shown in draft mode).
- **Purpose:** system-by-system positives/negatives with free-text "Positive For" and "Denied" summaries.
- **Layout:** toolbar **Expand All** · **Collapse All** · **Set all to normal** (disabled when read-only); then 12
  expansion panels (one per system), each header = icon, a **tri-state checkbox** (— / Abnormal / Normal), the system
  name and "(Abnormal)" / "(Normal)" / "(---)"; body = a 2-column grid of item tri-state checkboxes ("(Reported)" /
  "(Denied)" / "(---)"), each item with a details textarea when Reported (placeholder "Describe <item> details (e.g.,
  location, severity, duration)..."), and two textareas "Positive For" (`<system>AbnormalDetails`) and "Denied"
  (`<system>NormalDetails`).
- **Systems and items (complete, in display order):**

| System (`key`, label) | Items (`key` → label) |
|---|---|
| `rosGeneral` General | WeightLoss Weight loss · WeightGain Weight gain · Fatigue Fatigue · Weakness Weakness · Fever Fever or chills · NightSweats Night sweats |
| `rosNeuro` Neuro | Headaches · Dizziness · Seizures · Numbness "Numbness or tingling" · Weakness · MemoryLoss "Memory loss" |
| `rosHeme` HEME | EasyBruising "Easy bruising" · ProlongedBleeding "Prolonged bleeding" · Anemia "Anemia or fatigue" · BloodClots "History of blood clots" · SwollenLymphNodes "Swollen lymph nodes" · Transfusions "History of transfusions" |
| `rosHEENT` HEENT | VisionChanges "Vision changes" · HearingLoss "Hearing loss" · EarPain "Ear pain" · Tinnitus "Ringing in ears (tinnitus)" · Nosebleeds · Congestion "Congestion or runny nose" · SoreThroat "Sore throat" · Hoarseness |
| `rosResp` Respiratory | Cough "Cough (dry or productive)" · Dyspnea "Shortness of breath (dyspnea)" · Wheezing · Hemoptysis "Hemoptysis (coughing blood)" · ChestPain "Chest pain on breathing" |
| `rosCardio` Cardio | ChestPain "Chest pain or pressure" · Palpitations · Orthopnea "Shortness of breath on exertion or lying down (orthopnea)" · Edema "Swelling in legs (edema)" · Murmurs "History of heart murmurs" |
| `rosGI` GI | AppetiteChanges "Appetite changes" · Nausea "Nausea or vomiting" · AbdominalPain "Abdominal pain" · BowelChanges "Diarrhea or constipation" · BloodInStool "Blood in stool (hematochezia or melena)" |
| `rosGU` GU | Dysuria "Pain or burning during urination" · Frequency "Urinary frequency or urgency" · Hematuria "Blood in urine" · Incontinence · SexualDysfunction "Sexual dysfunction" · Menstrual "Menstrual irregularities (for females)" |
| `rosMSK` MSK | JointPain "Joint pain or swelling" · MuscleAches "Muscle aches" · BackPain "Back pain" · LimitedRange "Limited range of motion" · Stiffness |
| `rosSkin` Skin/Integumentary | Rashes · Itching · HairLoss "Hair loss" · NailChanges "Nail changes" · Bruising "Bruising or dryness" |
| `rosEndo` Endo | Temperature "Heat or cold intolerance" · Thirst "Increased thirst or urination" · SkinChanges "Hair/skin texture changes" |
| `rosPsych` Psych | Depression · Anxiety · MoodChanges "Mood changes" · Sleep "Sleep disturbances" · Hallucinations "Hallucinations or paranoia" |

  Item keys are `<systemKey><Item>` (e.g. `rosGeneralWeightLoss`), each with `<itemKey>Details`. 63 items in all.
- **Rules (tri-state logic):**
  - Item click cycles **null → true (Reported) → false (Denied) → null**; leaving "Reported" clears its details.
  - System value is **computed**: Abnormal if "Positive For" has text or any item is Reported; Normal if every item
    is Denied; otherwise "---".
  - System checkbox click cycles null → true → false → null and **bulk-sets** all items: Abnormal ⇒ items null and
    "Positive For" = "Reported"; Normal ⇒ all items false (Denied), both texts cleared; "---" ⇒ items null, texts
    cleared. If the system already holds detail that would be overwritten, confirm **"Set Main Field"** — "Are you
    sure you want to change all its existing details?" (Set / Cancel).
  - **Set all to normal** → confirm **"Set All to Denied"** — "Are you sure you want to set all Review of Systems to
    denied and overwrite existing entries?" (Set to Denied / Cancel) → every item false, every text "", one bulk PATCH.
- **API:** `PATCH /subjective/:id` (single keys on blur/debounce; bulk object for system/all operations).
- **UX notes:** the toolbar says "Set all to normal" but the dialog says "Denied"; "Abnormal/Normal" at system level
  vs "Reported/Denied" at item level is confusing; 63 checkboxes with three states and no keyboard shortcut; the
  indeterminate checkbox is visually close to unchecked.
- **Kit mapping:** panels → `accordion` (several open); tri-state checkbox → **NEW: triStateCheck** (null/yes/no
  with labelled states, keyboard cycling); grid of items → `multiple`-like chips would be clearer; textareas → `field`.

### History list sections (record grids inside Subjective)

All eight are `app-generic-record-form` instances driven by config (engine described in "Record grid engine").
Common header controls: a **"No known …" checkbox**, **Export** (upload icon, sky blue, tooltip "Export to Master …
List", shown when global `showMasterLogic` (default true) and the section has exportable data; disabled for
`AUDIT_READ_ONLY_ACCESS`), **Import** (download icon, tooltip "Import from Master … List", shown when
`showMasterLogic`). An **Add** button (`addButtonText`). Rows are shown as **cards** (12-column grid of fields; card
title + code chip + subtitle summary + ellipsised notes) that expand to edit.

"No known" flags (checkbox label → flag; checking it with existing rows asks "<title>" — "Checking "<subject>" will
delete all existing <noun>. Are you sure you want to continue?" Yes/No, then deletes the rows and blocks adding:
"<Noun> cannot be added or saved while '<label>' is selected. Please deselect it before proceeding."):

| Section | Checkbox label | Flag | Rows endpoint |
|---|---|---|---|
| Past Medical History | No Known Past Medical History | `isNoKnownPastMedicalHistory` | `/past-medical-history` |
| Surgical History | No Known Surgical History | `isNoKnownSurgicalHistory` | `/surgical-history` |
| Current Medications | Patient says they aren't taking any medications | `isNoKnownCurrentMedication` | `/medication` |
| Allergies | NKA (No Known Allergies) **and** NKDA (No Known Drug Allergies) | `isNoKnownAllergy`, `isNoKnownDrugAllergy` | `/allergy` |
| Screenings | No Screenings Performed | `isNoKnownScreening` | `/screening` |
| Previous Vaccinations | No Previous Vaccinations (tooltip "Mark no prior vaccinations") | `isNoKnownPreviousVaccination` | `/vaccination-order` (rows with `subjectiveId`) |
| Family History | NKFH (No Known Family History) | `isNoKnownFamilyHistory` | `/family-history` |
| Social History | No Known Social History | `isNoKnownSocialHistory` | `/social-history` |

NKA vs NKDA: NKDA is disabled while NKA is ticked; ticking NKA clears NKDA; ticking NKDA deletes only *drug*
allergies (types Singular Chemical, Brand/Generic Medication, Drug Class, RxNorm, NDC) after "Checking "No Known Drug
Allergies" will delete the N existing drug allergy/allergies. Other allergies are kept. Are you sure you want to
continue?"; while NKDA is on, drug allergy types are disabled in the type select and saving a drug allergy is blocked.

#### Past Medical History
- Add button "Add History"; empty "No past medical history added"; card title = condition, inline = condition + details.

| Label | Control | Req. | Validation | Options |
|---|---|---|---|---|
| Condition (`condition`) | text | yes (main field) | row is not created until filled; an empty new row is discarded on leave | — |
| Details (`details`) | expandable text | no | max 191 chars | — |

#### Surgical History
- "Add Surgery"; empty "No surgical history added". Fields: **Surgery** (`name`, text, required, placeholder "Surgery
  name"), **Details** (expandable, max 191).

#### Family History
- "Add Family History"; empty "No family history added".
- **Relation** (`relation`, select, required, no duplicates except "Other"): Mother, Father, Brother, Sister, Son,
  Daughter, Spouse, Maternal Grandmother, Maternal Grandfather, Paternal Grandmother, Paternal Grandfather, Maternal
  Aunt/Uncle, Paternal Aunt/Uncle, First Cousins, Other. **Details** (expandable, max 191).

#### Social History
- "Add Social History"; empty "No social history added"; card title = type.

| Label | Control | Req. | Shown when | Notes |
|---|---|---|---|---|
| Type (`typeId`) | select from `/social-history-type` | yes; no duplicates except "Other" | always | changing type clears employment/tobacco fields that no longer apply |
| Details (`details`) | expandable text, max 191 | required **unless** an employment/tobacco field is filled | always | — |
| Occupation (`occupation`) | lookup dialog → catalog `/odh-catalog/occupations` ("Select Occupation", search "Search by occupation name or code") | no | type name contains "employment" | stores `globalOccupationCatalogId` |
| Industry (`industry`) | lookup dialog → `/odh-catalog/industries` ("Select Industry", "Search by industry name or code") | no | employment | `globalIndustryCatalogId` |
| Place (`workplace`) | text "Place of work" | no | employment | — |
| Start / End (`startDate`, `endDate`) | date | no | employment | saved as date ints |
| Smoking status (`smokingStatus`) | select: Never smoker, Ex-smoker, Smoker, Unknown if ever smoked | **yes when type contains "tobacco"** | tobacco | Never/Unknown ⇒ years & pack-years forced to 0 and hidden |
| Years smoked (`yearsSmoked`) | number ≥ 0 | no | tobacco and smoker/ex-smoker | — |
| Pack-years (`packYearsQuantity`) | number ≥ 0 | no | same | — |

#### Current Medications (patient-reported)
- "Add Medication"; empty "No medications added"; first column frozen; bulk delete enabled; card subtitle = route,
  frequency, adherence, dose, instruction, duration; ellipsis = notes. Add opens the medication catalog lookup first
  (`triggerOnAdd`): picking one or more catalog entries creates rows (duplicates by RxCUI skipped).

| Label | Control | Req. | Options / rules |
|---|---|---|---|
| Name (`name`) | lookup dialog "Click to search and select" (medication catalog) | yes | shows a "linked to catalog" indicator + details (name, code) and a "retired" warning when the linked catalog entry is retired |
| Code (`medicationCode`) | lookup dialog | no | same catalog |
| Route (`route`) | select | no | Oral, Iv, Im, Subcutaneous, Inhalation, Topical, Rectal, Vaginal, Sublingual, Buccal, Transdermal, Nasal, Ophthalmic, Otic, Intradermal, Epidural, Intrathecal, Other |
| Instruction (`instructions`) | select | no | None, With Meals, Before Meals, After Meals, With/Before/After Breakfast, With/Before/After Lunch, With/Before/After Dinner |
| Frequency (`frequency`) | select | no | Once Daily, Twice Daily, Three Times Daily, Four Times Daily, Every Other Day, Weekly, Twice Weekly, Monthly, As Needed, Stat, Custom |
| Timing frequency / Timing period / Timing period unit | number / number / select (second, minute, hour, day, week, month, year) | required for Custom, or for As Needed once any timing value is set | shown for presets, As Needed and Custom (not Stat); enabled only for As Needed/Custom (presets fill them: e.g. Twice Daily = 2 per 1 day) |
| Duration (`lengthValue` + `lengthUnit`) | "length" control: number + Days/Weeks/Months/Years/Continue | no | "Continue" = ongoing |
| Category (`medicationCategory`) | select | no | Cardiology, Endocrinology, Neurology, Psychiatry, Pulmonology, Gastroenterology, Nephrology, Urology, Gynecology, Dermatology, Hematology, Rheumatology, Immunology, Oncology, Infectious Disease, Pain Management, Allergy, Ophthalmology, Otolaryngology, Pediatrics, Geriatrics, Emergency Medicine, Critical Care, Anesthesiology, Other |
| NDC (`ndc`) | text | no | — |
| DAW/SP (`isDAW`) | select SP / DAW | hidden | — |
| Dose quantity / Dose unit (`doseQuantityValue`, `doseQuantityUnit`) | number / select of ~80 dose units (Ampule … Wafer; mg, mL, g, kg, L, mEq, fl oz, gal, oz, lb, pt, qt, mm …) | no | — |
| Adherence (`adherence`) | select | no | Taking medication as directed, Not taking medication as directed, Medication partially taken, Dose missed, Stopped taking, Never started |
| Patient Reported? (`reportedBoolean`) | select (read-only) | — | display only |
| Notes (`notes`) | expandable text "Enter any notes" | no | — |

- Save is blocked with a toast (on "Done") when frequency timing is incomplete: "Custom frequency requires timing
  frequency, timing period, and timing period unit." / "When any timing field is set for As Needed, timing
  frequency, timing period, and timing period unit are all required."
- Header extra: **Verify Medications & Codes** (search icon, blue; hidden when "no current medications"): if a save
  is pending → warning toast "Medications are being saved, trying again in 5 seconds..." and retries; with no rows →
  "No medications found to verify"; else AI progress "Verifying Medications & Codes..." (~8 s) calling
  `POST /medication/search-candidates {medications:[…]}`, then opens the code candidate dialog (Part B's
  `app-code-candidate-dialog`) titled "Select Medications & Codes" (columns "Medication" / "Medication Code", no billable column,
  5 results + "View More" paging by 5, empty "No medication codes found"); chosen candidates update name, code and
  catalog link on each row (`PATCH /medication/:id` per change). No hits → "No medication codes found for any medications"; error → "Failed to verify
  medications. Please try again."

#### Allergies
- "Add Allergy"; empty "No allergies added"; card title = substance with code chip; subtitle = type + allergy/
  intolerance; ellipsis = reaction (with label).

| Label | Control | Req. | Options |
|---|---|---|---|
| Substance (`substance`) | autocomplete "Search for an allergy..." (allergy catalog; selecting fills type and code) | yes | — |
| Allergy Type (`allergyType`) | select | no | Singular Chemical, Brand Medication, Generic Medication, Drug Class, RxNorm, NDC, Food, Environmental, Contact Material, Biological, Other |
| Allergy Code (`allergyCode`) | text | no | — |
| Allergy / Intolerance (`allergyIntoleranceType`) | select | no | Allergy, Intolerance |
| Verification (`allergyVerificationStatus`) | select | no | Unconfirmed, Confirmed, Refuted |
| Reaction (`reaction`) | expandable text, max 191 | no | — |

- Header extra: **Verify Allergies & Codes** (tooltip "Search and verify allergy codes with <e-Rx vendor>" — external
  e-Rx vendor; hidden when NKA) → see "Allergy code verification dialog".

#### Screenings (history of screenings already done)
- "Add Screening"; empty "No screenings added"; card title = type; subtitle = performed + date.

| Label | Control | Req. | Options |
|---|---|---|---|
| Type (`screeningTypeId`) | select from `/screening-type` | yes | e.g. Depression Screening, Anxiety Screening, Unhealthy Alcohol Use Screening, Health-Related Social Needs Screening, ADL Assessment, Difficulty Walking or Climbing Stairs Assessment, Physical Activity Screening (catalog-driven) |
| Administered Date (`administeredDate`) | precision date: Exact year / Exact month-year / Exact day-month-year / Approximately | no | stored as `administeredDateInt` + `administeredDatePrecision` |
| Performed (`status`) | select Yes (PERFORMED) / No (NOT_PERFORMED) | no | — |
| Details | expandable text, max 191 | no | — |

- Row actions: **questionnaire** icon — "Open this screening's questionnaire tab" (when it already has a scored
  questionnaire) or "Administer as a scored questionnaire" (for screening types mapped to an instrument: Depression →
  PHQ-9, Anxiety → GAD-7, Unhealthy Alcohol Use → AUDIT-C, Health-Related Social Needs → HRSN, ADL → Katz ADL,
  Difficulty Walking → WG-WALK, Physical Activity → PAVS); it emits to the shell, which opens the screening tab
  (Part C). **Link** icon — "Link this screening to master problems" / "Change linked problems (N)" (only for the
  HRSN screening with answers, behind feature flag `enableScreeningToMasterProblemLinking`) → lazy-loaded "problem
  link" dialog (820 px; data: patient, screening, current `problemListIds` from `GET /screening/:id/linked-problems`
  *(path inferred from `getLinkedProblems`)*).

#### Previous Vaccinations
- Title "Previous Vaccinations"; "Add Vaccination"; empty "No vaccinations added"; first column frozen.

| Label | Control | Req. | Rules / options |
|---|---|---|---|
| Vaccination Type (`vaccinationTypeId`) | select from `/vaccination-type` | yes | — |
| CVX (`vaccinationTypeCvxId`) | select "<cvx>-<display>" | no | disabled until a type is chosen; options = that type's CVX codes |
| Administered Date | precision date | no | on save computes `timeSinceAdministration` + unit from the visit date |
| Details | expandable text | no | — |
| Timing / Unit (`timeSinceAdministration`, `timeSinceAdministrationUnit` Days Ago/Weeks Ago/Months Ago/Years Ago) | number + select, **disabled (derived)** | — | — |
| Cert. Status (`status`) | select | no | Completed, Entered in Error, Not Done |
| Official facility record? (`primarySource`) | Yes/No | no | hidden unless flag `enablePrimarySourceForVaccinations` |
| Status Reason (`statusReason`) | select | no | Patient Refused, Medical Contraindication, Allergy, Vaccine Unavailable, Already Immune, Patient Ill, Religious Objection, Out of Stock — enabled only when status = Not Done |

- **UX notes (all lists):** card grid with 12-column spans is dense; "Patient Reported?" is shown but read-only;
  verification relies on an external vendor and shows vendor names in tooltips; each list has its own Import/Export
  pair (8 × 2 buttons) instead of one sync action; empty new rows silently disappear.
- **Kit mapping:** each list → **NEW: recordGrid**; "No known" checkbox → `toggle`; Import/Export → buttons in the
  card header + `dialog`; precision date → **NEW: precisionDateInput**; frequency group → **NEW: dosageFrequencyInput**;
  lookups → `combobox` / **NEW: catalogLookupDialog**.

---

## Objective tab (`app-objective-form-interface`)

- **Route / entry:** note editor → tab "Objective".
- **Roles:** as Subjective (read-only rules come from the shell).
- **Purpose:** vital signs, repeated BP, physical examination, free-text results, comments.
- **Layout:** section nav (Physical Exam [hidden in pre-consult], Vitals, Repeated BP, Lab / Imaging, Comments) →
  **Physical Examination** card (not in pre-consult states) → **Vital Signs** card → **Repeated BP** grid (with a
  legacy "Other repeated vitals" read-only textarea when old data exists) → **Lab Results & Imaging** card (three
  textareas: Lab Results, Imaging Results, Other Results — keys `labResults`, `imagingResults`, `otherTests`) →
  **Additional Comments** (`comments`) → spelling popover.
- **API:** `PATCH /objective/:objectiveId {field: value}` (3 s debounce, immediate on blur); response may carry
  server-computed pediatric percentiles which are applied; BP rows via `/blood-pressure-reading`
  (POST/PATCH/DELETE, PATCH `/order`); `GET /resultable/objective` (normal/warn ranges used for colouring).
- **Objective payload keys:** `temperature, heartRate, respiratoryRate, bloodPressureDataAbsentReason, spO2,
  oxygenFlowRateValue, oxygenConcentrationValue, height, weight, bodyMassIndex, generalAppearance, physicalExam,
  physicalExamGeneral … physicalExamPsychiatric (16), physicalExamBreastsChaperonePresent,
  physicalExamGenitalRectalChaperonePresent, labResults, imagingResults, otherTests` (+ `systolic`, `diastolic`
  derived, `headCircumferenceValue`, percentiles, `repeatedVitals` legacy, `comments`).

### Vital Signs (`app-vitals`)

| Label (icon) | Key | Control | Unit | Validation / rules |
|---|---|---|---|---|
| Temperature (thermostat) | `temperature` | number, step 0.1, placeholder "Temp" | °F | colour by range |
| Heart Rate (favorite) | `heartRate` | number "HR" | bpm | colour by range |
| Resp. Rate (air) | `respiratoryRate` | number "RR" | rpm | colour by range |
| O2 Saturation (local_hospital) | `spO2` | number 0–100, step 0.1 "O2 Sat" | % | colour; checkbox **"On O2"** opens the Oxygen support panel |
| Oxygen support → Flow rate | `oxygenFlowRateValue` | number ≥ 0, step 0.1 "Flow" | L/min | shown when "On O2"; unticking clears both values |
| Oxygen support → Concentration | `oxygenConcentrationValue` | number 0–100 "Concentration" | % | same |
| Systolic (trending_up) "auto" | `systolic` | **read-only**, tooltip "Latest from the Repeated BP readings" | mmHg | derived |
| Diastolic (trending_down) "auto" | `diastolic` | read-only | mmHg | derived |
| Height (height) | `height` | number, step 0.1 | inches | never coloured |
| Weight (scale) | `weight` | number, step 0.1 | lbs | never coloured |
| BMI (fitness_center) | `bodyMassIndex` | number, editable | — | **auto-calculated** when height and weight are both > 0: `weight / height² × 703`, 2 decimals; cleared if one is removed |
| Head circumference (face) | `headCircumferenceValue` | number ≥ 0 "OFC" | inches | **pediatric only** (age < 18 from DOB) |
| Pediatric measurements: Weight-for-height percentile, BMI-for-age percentile, Head OFC percentile | `weightForHeightPercentile`, `bmiForAgePercentile`, `headOfcPercentile` | read-only | % | computed by the server, pediatric only |

- **Colouring rule:** each vital's icon is coloured from the resultable range of its abbreviation (TEMP, HR, RR,
  SpO2, SBP, DBP, BMI): **critical** red `#dc2626` when below `warnLow` or above `warnHigh`; **warning** amber
  `#d97706` when outside `normalLow–normalHigh`; **normal** green `#16a34a`; grey `#6b7280` when no value or no range.
- **Vital trend:** opened from the header vitals (shell) — see "Vital trend card".
- **Kit mapping:** grid of vitals → `field` (number with unit suffix) + **NEW: vitalTile** (value, unit, range tone,
  trend link); BMI auto-calc → derived field; oxygen sub-panel → `toggle` revealing fields.

### Repeated BP (record grid, table layout)

- Title "Repeated BP" (icon monitor_heart) with leading text **"Avg <sys>/<dia>"** (average of readings);
  "Add Reading"; empty "No blood pressure readings recorded"; first column frozen.
- Columns: **Systolic** (number, required, "mmHg"), **Diastolic** (number, required, "mmHg"), **Date & Time**
  (`measuredAt`, datetime, "When it was taken"). Save blocked with "Enter both systolic and diastolic." when only one
  is filled. Payload rounds to integers, `readingSource: "MANUAL"`.
- **Pin toggle per row** (push_pin): tooltip "Pin this reading for Vital Signs"; active "Manually selected for Vital
  Signs — click to clear"; auto-selected rows show "Selected by AI for Vital Signs — click to pin manually" /
  "Selected by latest rules for Vital Signs — click to pin manually" / "Selected for Vital Signs — click to pin
  manually". Only one row can be MANUALLY_SELECTED.
- **Which reading feeds Vital Signs (systolic/diastolic):** manually pinned → AI-selected (`BY_AI`) →
  rules-computed (`COMPUTED_BY_RULES`) → otherwise the latest by `measuredAt` (ties by order). Adding a reading clears
  the "no BP" reason.
- Header controls: checkbox **No BP Recorded** (checked automatically when there are no readings; disabled then;
  tooltip "No blood pressure was recorded for this visit; add a reading to clear it"); checking it with readings asks
  **"No BP Recorded"** — "Checking "No BP Recorded" will delete all recorded blood pressure readings. Are you sure you
  want to continue?" (Yes/No) → deletes rows and sets reason = Unknown. Select **Reason not recorded** (placeholder
  "Reason…", tooltip "Why no blood pressure was recorded"; shown when no BP): Not Performed, Asked Declined, Asked
  Unknown, Temporarily Unknown, Unknown → `bloodPressureDataAbsentReason`.
- **Kit mapping:** `dataTable` (editable) / **NEW: recordGrid** table mode with **NEW: rowPin** toggle; average →
  header badge.

### Physical Examination

- Header: title "Physical Examination" (stethoscope) + draft group toggle; button **Set all to normal** (disabled when
  read-only) → confirm **"Mark All Systems as Normal?"** — "This will fill all empty physical exam fields with normal
  findings based on the patient's gender. Existing entries will not be overwritten." (Mark All as Normal / Cancel).
- Legacy read-only fields at top: **General Appearance** (`generalAppearance`) and **Physical Exam** (`physicalExam`,
  always disabled) — preview labels them "(deprecated)".
- 16 system textareas, each with a draft toggle, a **"Fill with normal findings"** wand button (asks "Replace
  Existing Text?" — "This field already contains text. Do you want to replace it with normal findings?" Replace /
  Cancel when not empty) and a **"Clear text"** ✕ button (disabled when empty):

| System (key) | Placeholder | Normal-findings template inserted |
|---|---|---|
| General (`physicalExamGeneral`) | Overall look, orientation, distress, nourishment | No distress. Pt alert, oriented x3 and cooperative. |
| Skin | Rashes, lesions, texture, color, abnormalities | Normal appearance; no bruising or rashes. Normal texture and temperature. |
| Head | Skull, scalp, tenderness, deformities | Normocephalic, atraumatic. Hair evenly distributed. No tenderness, masses, depressions, or scarring. |
| Eyes | Vision, pupils, movements, conjunctiva, fundoscopic exam | Eyelids normal. Conjunctivae clear; sclera non-icteric. No nystagmus. EOMI. PERRLA. |
| Ears | Canals, eardrums, hearing assessment | External ears without lesions. Canals clear. Tympanic Membranes normal. Hearing intact. |
| Nose | Mucosa, septum, turbinates | Nares patent bilaterally. Nasal mucosa normal. Septum midline. |
| Throat | Lips, tongue, teeth, gums, tonsils, pharynx | Oral mucosa pink and moist with normal dentition. Tongue normal with symmetrical movement. Pharynx normal. |
| Neck | Thyroid, trachea, masses, mobility | Supple, full ROM. No adenopathy. Trachea midline. No thyromegaly or palpable masses. |
| Cardiovascular | Heart sounds, rhythm, pulses, edema | Chest normal. RRR. Normal S1/S2. No murmurs, gallops, or rubs. |
| Respiratory | Breath sounds, effort, air movement | No distress. Chest wall symmetric. Lungs clear bilaterally. No wheezes, rales, or rhonchi. |
| Breasts (+ "Chaperone present" checkbox `physicalExamBreastsChaperonePresent`) | Masses, tenderness, nipple changes | female only: "Breast symmetric without tenderness, palpable masses, skin changes, dimpling, or nipple discharge or inversion."; none otherwise |
| Abdomen | Abdomen, organs, bowel sounds, tenderness | The abdomen is symmetrical without distention; Bowel sounds are normal. No inguinal hernias noted. |
| Genital/Rectal (+ "Chaperone present" `physicalExamGenitalRectalChaperonePresent`) | External genitalia, pelvic or male/female exam, rectal tone, hemorrhoids, masses | gender-specific: male (genital + rectal + prostate text), female (pelvic + bimanual text), other (external genitalia + rectal) |
| Extremities | Joints, muscles, spine, gait, range of motion | Atraumatic, no deformity. No cyanosis, clubbing, or edema are noted. Full ROM all joints. Cap refill <3 sec. |
| Neurological | Reflexes, strength, sensation, cranial nerves | Motor and sensory examination of the upper and lower extremities is normal. Gait and cerebellar function are also normal. Reflexes are normal and symmetrical bilaterally in both extremities. |
| Psychiatric | Mood, affect, judgment, orientation | Mood and affect appropriate. Judgment and insight good. No suicidal or homicidal ideation. |

- **UX notes:** normal templates are hard-coded strings (not configurable per clinic/specialty); the gender-based
  templates use the registered gender only; chaperone checkbox exists only for two systems; legacy fields still
  render.
- **Kit mapping:** system list → **NEW: examSystemList** (row per system: textarea + quick-fill normal + clear +
  chaperone flag + draft keep toggle); "Set all to normal" → button + `dialog`.

### Vital trend card / dialog (`app-vital-trend-dialog`)

- **Entry:** shell header vitals chips (BP, HR, RR, Temp, SpO2, Weight, BMI) and the patient chart; dialog 480 px.
- **Layout:** header with a sensor dot, the vital label and a "HISTORICAL" badge; stats row **Current** ("Current
  visit") and **Previous** ("Previous visit") with values (BP as "sys/dia", "—" when missing) and unit; range tabs
  **7d / 30d / 90d** (default 90d, narrowed automatically when all data is newer than 7/30 days); a line chart
  (markers, dashed grid, datetime x-axis, unit on y-axis, normal/warning range bands from resultables); footer
  "Historical vitals from patient record" + **Close**.
- **States:** loading; error "Failed to load historical data."; empty chart when no points.
- **API:** `GET /patients/{blood-pressure|body-temperature|heart-rate|respiratory-rate|weight|height|bmi|spo2}/:patientId
  ?currentSoapNoteNumber=` (series); `GET /resultable/objective?page=1&per_page=200` (ranges); the shell also loads
  `GET /soap-note/vitals-trend?patientId&currentSoapNoteId[&currentSoapNoteNumber]` for "previous" values. Live vitals
  for the appointment arrive over the app's websocket (`appointmentId` channel) and refresh the header values.
- **Kit mapping:** `chart` (line, range bands, tooltips, accessible table) + `tabs` (segmented ranges) + `facts`
  (current vs previous) inside `dialog`.

---

## Allergy code verification dialog ("Select Allergies & Codes", `app-allergy-selection-dialog`)

- **Route / entry:** Subjective → Allergies header → **Verify Allergies & Codes**.
- **Roles:** anyone with edit rights on the note (button hidden when NKA is ticked; disabled in read-only).
- **Purpose:** match the free-typed allergies to the e-prescribing vendor's allergy catalogue so they carry a coded
  substance, code and type (needed for drug–allergy checks at prescribing).
- **Pre-checks (toasts):** only allergies whose type is empty or a drug type (Singular Chemical, Brand Medication,
  Generic Medication, Drug Class, RxNorm, NDC) are sent; none → "No verifiable allergies found. Only allergies with
  <e-Rx vendor>-compatible types (Singular Chemical, Brand Medication, Generic Medication, Drug Class, RxNorm, NDC) can be
  verified."; a substance shorter than 3 characters → "Please fix or type the correct name for the following
  allergies (minimum 3 characters required): "<names>""; no note id → "Visit note ID is required".
- **Call:** AI progress overlay "Verifying Allergies & Codes..." (~10 s) → `POST /soap-note/:id/search-allergies
  {allergies:[…]}` → per allergy `searchResults[]`. None found → "No allergy codes found for any allergies"; error →
  "Failed to verify allergies. Please try again." (or server message).
- **Layout (1200 px, max 95vw/90vh, not closable by backdrop):** sticky header "Select Allergies & Codes" +
  **Expand All / Collapse All**; an accordion (multi) with one panel per allergy — header shows the typed name, its
  current code badge and type badge (red when the code/type matches no result), and once a replacement is chosen
  "Replaced by <name> <code> <type>" or "Keep Original"; body = results table **Replace By** (radio-like select) ·
  **Allergy Name** · **Allergy Code** (several codes, matched ones highlighted) · **Allergy Type** · **Match** (badges
  "Exact Code", "Exact Type", "Substance Match" and a quality word Perfect / Good / Partial from `matchScore`: ≥10 =
  exact row style, 1–9 = partial); empty "No allergy codes found for this allergy". Sticky footer **Cancel** ·
  **Confirm** ("Updating..." while busy; disabled until at least one change is selected).
- **Rules:** a result with exact code + type + name is **auto-selected**; clicking a selected row unselects it.
  Confirm opens **"Confirm Allergy Replacements"** — "The following allergies will be replaced:" list of "Original:
  name code type → New: name code type", "Do you want to proceed with these replacements?" (Cancel / Confirm)
  (`app-allergy-replacement-confirm-dialog`). Then each row is updated (`PATCH /allergy/:id` substance =
  vendor `Descr`, allergyCode = vendor id, allergyType mapped from the vendor's numeric type 0–5) and the form
  refreshes; with no changes the dialog just closes.
- **UX notes:** two nested dialogs for one decision; vendor jargon ("Descr", numeric types) leaks into labels; 1200 px
  minimum width breaks on small screens.
- **Kit mapping:** `dialog` (full-screen sheet on phones) + `accordion` + `dataTable` with single-select rows +
  `status` badges for match quality; confirmation → `dialog`. **NEW: codeMatchPicker** (per source term: candidate
  table with match evidence, auto-pick perfect match, keep-original option).

### Allergy autocomplete (`app-allergy-autocomplete`)
- Substance input "Search allergy..." / "Search for an allergy..."; searches after **2+ characters** typed by the
  user (not on initial value) via `POST /<eRxVendor>/searchAllergy?soapNoteId=<id> {name}` (no debounce, previous
  request cancelled); dropdown in an overlay: rows with name, type, code(s); "Searching..." while loading; "No
  allergies found". Keyboard: ↓/↑ move, Enter picks, Escape closes. Picking fills substance, and — when those
  columns exist — allergy type (mapped) and code.
- **Kit mapping:** `combobox` (async source, min chars, keyboard nav, empty state).

## Master-list Import dialog (per section, `app-generic-import-dialog`)

- **Route / entry:** section header **Import** (download icon) in any of the 8 Subjective lists (shown when global
  `showMasterLogic`, default on). Also used from the patient chart (PHR agent).
- **Purpose:** copy items from the patient's longitudinal master list (PHR) into this visit's section.
- **Layout:** header (section icon + title, e.g. "Import from Master Past Medical History List") + ✕ ("Close
  dialog"); optional description; **Select all** checkbox; list of **cards**, one per master item: checkbox,
  primary value (e.g. condition/substance/name), secondary fields, notes line (notes icon), and a disabled reason
  chip ("Already exists" for duplicates of rows already in the note, "Not importable", "Incomplete Data" — screenings
  without a date); footer **Cancel** · **Import (N)** ("Importing..." while busy).
- **States:** "Loading data..."; error (error_outline + message); empty "No items found in master list.".
- **Rules:** duplicates are pre-unchecked and disabled; a master "No known …" flag appears as an importable item;
  importing it when the section has rows asks **"Import <title>"** — "Importing <flag text> will delete all existing
  <noun>. Do you want to continue?" (Yes, Import / Cancel); importing other items while the flag is on warns "<flag
  text> was imported. <Noun> cannot be imported while it is enabled." On import every item is `POST`ed to the section
  resource with the next `orderNo` and the section's `subjectiveId`; success toast "Imported N <section> successfully";
  failure "Failed to import some <section>. Please try again."; missing patient → "Patient ID not found. Cannot import
  <section>."; missing subjective → "Subjective ID not found. Cannot import <section>.". In addendum mode the
  addendum service's "blocked save" signal is raised so the shell re-saves the addendum snapshot (see shared
  mechanics).
- **API:** `GET /master-<x>-list/patient/:patientId?page=1&per_page=1000` (via each master service), `GET
  /master-clinical-fields/...` (no-known flags), then `POST /<section-resource>` per item.
- **Kit mapping:** `dialog` + list of `card`s with `toggle`/checkbox + `emptyState`; **NEW: importPicker** (select
  rows from a source list, duplicates disabled with reason, select-all, count on the primary button).

## Master-list Export dialog (per section, `app-generic-export-section-dialog` + `app-generic-export-dialog` + `app-export-master-<section>-section`)

- **Route / entry:** section header **Export** (upload icon), shown when `showMasterLogic` and the section can be
  exported (rows exist or its "No known" flag is set; screenings need at least one PERFORMED row with a date); the
  button stays visible but disabled for `AUDIT_READ_ONLY_ACCESS` users.
- **Purpose:** push this visit's items into the patient's master list (update / reactivate matching entries).
- **Pre-checks:** "Patient ID not found. Cannot export <section>."; no items → info toast "No <items> found to
  export."; master list load failure → "Failed to load Master <X> List. Please try again.".
- **Layout (960 px, max 80vh):** header with icon + "Export to Master <X> List" (titles: Past Medical History,
  Allergy, Surgical History, Family History, Social History, Medication, Vaccination, Screening) + ✕; content = the
  section's export component which renders **two tabs**: **Items to Export** (list icon; count) and **Master List**
  (table_chart icon; the live master list component embedded, lazy-loaded on first open; edits there refresh the
  export list). Each export row: checkbox, name, a source badge, field-by-field values (changed values shown as
  "old → new" with per-field styling), notes, warnings (warning icon), and state labels **"Reactivate Inactive Item"**,
  **"Update existing item"** or disabled reason (default "Already exists"). An **AI exclusions banner** lists items an
  LLM suggested not exporting (see below). Footer **Cancel** · **Export (N)** (upload icon; disabled when none
  checked; "Exporting..." while saving).
- **Rules:** duplicate detection per config (`duplicateCheck` keys); inactive (ended) master matches can be
  reactivated, active matches updated (only when the config allows); the "No known" flag export first confirms
  **"Export <title> to <Master List>"** — "Exporting "<flag text>" will mark the existing <noun> in the <Master List>
  as inactive. Are you sure you want to continue?" (Yes, Continue / No) when active master entries exist, then
  `upsert` `/master-clinical-fields` for the patient. "Please select at least one item to export."; success
  "Successfully exported N item(s)." (or config message); failure "Failed to export items. Please try again.".
- **API:** master services `/master-allergy-list`, `/master-medication-list`, `/master-past-medical-history-list`,
  `/master-surgical-history-list`, `/master-family-history-list`, `/master-social-history-list`,
  `/master-vaccination-list`, `/master-screening-list` (GET by patient; POST/PATCH for export), `/master-clinical-fields`
  (no-known flags, by patient id).
- **UX notes:** one Export and one Import per section (16 buttons) + an "Export Master Data" dialog at the end —
  three ways to do the same sync; the diff view is good but dense.
- **Kit mapping:** `dialog` + `tabs` + list with checkboxes + **NEW: diffRow** (old → new per field) + `status` labels
  (Update / Reactivate / Already exists).

## Export Master Data dialog (all sections, `app-exporting-master-dialog`)

- **Route / entry:** shell header / more-menu action with the upload icon (`openExportToMasterList`; see shell part).
  Not available for order-only notes. Pre-checks: "Patient information not available"; global `showMasterLogic` off →
  "Master list export is not enabled".
- **AI pre-review:** before the dialog opens the AI progress overlay "AI reviewing master list exports..." (~12 s)
  calls `POST /soap-note/:id/export-master-suggestions` (streamed when possible) with `{llmModel, subjectiveItems,
  assessmentItems, planItems}` and receives `excludedItemKeys` (+ reasons). If some sections fail: warning "Partial
  Suggestions Unavailable" — "AI could not process some sections, so items are included by default."; total failure:
  "AI Could Not Process Some Sections" — "AI could not process one or more sections. Items are included by default."
  (the dialog still opens). Items sent: assessment problems (except to-be-decided ones), differential diagnoses that
  have an action, allergies and every "No known" flag, PMH, family, surgical, social histories, vaccinations,
  screenings and medications.
- **Purpose:** one place to push everything from the visit to the patient's master lists (960 px, max 90vh).
- **Layout:** header "Export Master Data" + ✕; master "select all" checkbox; **AI suggested exclusions** collapsible
  panel (warning_amber icon, "<n> items excluded", grouped by Differential Diagnoses, Problems, Medications, Allergies,
  Past Medical History, Family History, Surgical History, Social History, Vaccinations, Screenings; each item shows
  label + reason and "Click to include" — clicking includes it, toast "Item added and will be exported to master
  lists."); then 9 collapsible **sections**: Master ICD-10 List (healing), Master Past Medical History (history),
  Master Surgical History (medical_services), Master Medication (medication), Master Allergies (warning), Master
  Vaccinations (vaccines), Master Screenings (monitor_heart), Master Family History (family_restroom), Master Social
  History (people) — each with expand chevron, icon, title, a section checkbox, "selected/total" count and an upload
  button (tooltip "Export selected items from this section"); section bodies embed the per-section export components
  (problem list rows show a tag P / DD and "ICD-10: <code>"); "Loading...", "No items available". Footer **Cancel** ·
  **Export All Selected (N)**.
- **Actions:** per section export → confirm **"Confirm Export"** — "Are you sure you want to export N selected item(s)
  from "<section>" to the Master List?"; export all → "Are you sure you want to export N selected item(s) to the
  Master Lists?" (Export / Cancel, upload icon).
- **API:** `GET /master-export-bulk/patient/:patientId` (all master lists + clinical fields in one call; on error an
  empty bulk is used), then per-section exports as above. Counts are polled from child components every 1 s.
- **Kit mapping:** `dialog` (full-screen) + `accordion` sections with counts + **NEW: aiExclusionsBanner** (collapsible
  list of AI-excluded items with reasons and one-click include).

## Import into visit note ("Import from Master Lists", `app-import-soap-note-dialog`)

- **Route / entry:** opened by the shell — automatically when a visit note is first opened before any interview
  (`shouldOpenMasterListImport`: visit note, not completed/closed, no pre-consult or consult transcript yet), and on
  demand (`canOpenMasterListImport`: visit note not completed/closed).
- **Purpose:** seed a new visit with the patient's standing history and last height.
- **Layout:** header "Import from Master Lists" + subtitle "Select the items you want to import." + ✕; group
  **Vitals** — "From previous Visit note (<date>)" with checkbox "Height: <value>" (default ticked; value from
  `GET /soap-note/import-vitals-data?patientId&currentSoapNoteId` → `{height, noteDateInt}`); group **Subjective /
  From master lists** with one importable list per section that has active master items or a master no-known flag:
  Past Medical History, Surgical History, Medications, Allergies, Vaccinations, Screenings, Family History, Social
  History (icons as in the form). "Loading master list data...". Footer **Cancel** · **Import (N)** (disabled when
  nothing selected or read-only).
- **Rules:** sections are hidden when the master list has nothing active; items are pre-ticked; no-known flags are
  importable items ("NKA (No Known Allergies)", "NKDA (No Known Drug Allergies)", "Patient reports no current
  medications", "No Known Past Medical History", …). Conflicts confirm before importing: **"Import NKA"** — "Importing
  NKA (No Known Allergies) will delete all existing allergies. Do you want to continue?" (Yes, Import NKA);
  **"Import Allergies"** — "Importing allergies will set "No Known Allergies (NKA)" to false. Do you want to
  continue?"; **"Import No Current Medications"** — "Importing "Patient reports no current medications" will delete
  all existing medications. Do you want to continue?"; **"Import Medications"** — "Importing medications will clear
  "Patient says they aren't taking any medications". Do you want to continue?"; similar generic prompts for the other
  flags. Import creates rows through each resource and PATCHes the objective height; failure "Failed to import data.
  Please try again."; no patient → "Patient ID not found. Cannot import from master lists.". Screenings imported from
  an intake questionnaire keep `questionnaireType/version` and answers.
- **API:** `GET /soap-note/:id`, `GET /master-export-bulk/patient/:patientId`, `GET /soap-note/import-vitals-data`,
  then POSTs per item + `PATCH /objective/:id {height}`.
- **Kit mapping:** `dialog` + grouped checkbox lists (**NEW: importPicker** grouped mode) + `facts` (previous height).

## Screening ↔ master problem link dialog (`app-problem-link-dialog`, lazy chunk)

- **Entry:** Screenings row link icon (HRSN screening with answers, flag-gated).
- **Layout (820 px):** title "Link Problems — <screening name>" (default "SDOH Screening"); filter tabs **All (N)** /
  linked; search "Filter problems"; paged table **Problem · ICD-10 · Onset** with checkboxes ("Problem list pages"
  paginator); **Clear all**; footer **Cancel** · **Update Links**.
- **States:** "No problems on this patient's master problem list yet."; "No linked problems yet. Switch to All to
  select some."; errors "Unable to load the problem list or current links." / "Unable to update the linked problems."
- **API:** linked problems `GET /screening/:screeningId/linked-problems` *(inferred)* → `problemListIds`; update on
  confirm *(endpoint inside the lazy chunk, not resolved)*.
- **Kit mapping:** `dialog` + `tabs` + `dataTable` with checkbox column + `pagination`.

## Ask questions panel (`app-ask-questions`)

- **Route / entry:** shown inside the interview steps (NP step 1 "Sick Visit Questions" / "Preventive Questions"
  tabs, RN steps — Part D documents the hosts).
- **Purpose:** AI-suggested questions to ask and physical-exam manoeuvres to perform, ranked, with the reason for
  each; the clinician ticks them off as they go.
- **Inputs:** `questions[]`, `physicalExams[]`, `displayMode` (`both` | `questions` | `physicalExams`),
  `deletedQuestionTexts`, `deletedPhysicalExamTexts`. Item = `{suggestedQuestionId, visitKind SICK|WELL, text, state
  NEW|ASKED|DELETED_BY_USER|DELETED_BY_AI, type question|physical_exam, questionTag (comma list), recommendationLevel
  HIGHEST|HIGH|MEDIUM|LOW|LOWEST, reasoning}`.
- **Layout:** list of question cards — tag chips (colour groups: "Billable Specificity" = billable; History Taking,
  Medication & Allergy Review, Women's Health, Pediatric & Developmental, Chronic Disease Monitoring, Post-Procedure /
  Post-Discharge Follow-up = history; Red Flag Identification = red-flag; Screenings & Investigations, Preventative
  Care = orders; Safety & Safeguarding = urgent; other = default), the question text, hint "Click when asked", an ⓘ
  button (tooltip = reasoning, aria "Why this question"), a delete/undo button, and ✕ "Permanently delete" for deleted
  items. Physical-exam cards: monitor_heart icon, a system tag (one of General, Skin, Head, Eyes, Ears, Nose, Throat,
  Neck, Cardiovascular, Respiratory, Breasts, Abdomen, Genital/Rectal, Extremities, Neurological, Psychiatric, else
  "GENERAL"), "BILLABLE SPECIFICITY" tag when tagged so, text, delete/undo, permanent delete. Card colour by
  recommendation level; entering/leaving animation.
- **Actions:** click a question → state ASKED, it fades out (~420 ms) and is persisted; delete → DELETED_BY_USER,
  moved to the bottom (struck); undo → NEW, moved to the top; permanent delete → removed from the list (not
  persisted as a state). Persisting = `PATCH /soap-note/:id/suggested-questions/:suggestedQuestionId {state}`; list
  loaded via `GET /soap-note/:id/suggested-questions`; generation (hosts) via `POST /soap-note/:id/get-questions`.
- **Rules:** sort = non-deleted first, then "Billable Specificity" items, then by recommendation level.
- **UX notes:** "click when asked" is an invisible affordance (whole card is the button); deleted items stay visible
  at the bottom; no keyboard support beyond buttons.
- **Kit mapping:** **NEW: suggestionChecklist** (ranked AI suggestions with tags, reason tooltip, done / dismiss /
  undo / remove; persisted state per item) — reusable for any AI checklist.

## Spelling suggestions popover (`app-spelling-suggestions-popover` + inline copies in the forms)

- **Behaviour:** the shell triggers a batch spell scan of the note text `POST /soap-note/:id/spellcheck` (debounced
  800 ms after edits) which returns annotations `{field, word, itemId?}`; flagged words are highlighted in inputs and
  in the preview. When the focused input contains a typo, a floating popover (positioned at the input) shows
  "Spelling Suggestions" (spellcheck icon), "Suggestions for "<word>":" and suggestion buttons loaded from
  `GET /soap-note/spelling/suggestions?word=` ("Loading...", "No suggestions found"). Clicking a suggestion replaces
  the whole word (case-preserving first letter) in the field or in the list row field and autosaves it. Words can be
  ignored (ignored keys kept per session).
- **Kit mapping:** **NEW: spellCheckPopover** (anchored popover with suggestions; works with plain inputs and grid
  cells).

## Result link picker ("What is this order note responding to?", `app-result-link-picker-dialog`)

- **Entry:** order-note flow (order note responding to a result report — clinical-ops / order-note part) and editing
  an order note's links from its "responding to" card (`app-order-note-responding-to-card`).
- **Layout:** header "What is this order note responding to?" + close; list of result rows with checkbox, orderable
  name, flag chip (CRITICAL red / WARNING amber) and "Collected <date>" ("date not recorded" when missing); footer
  **Skip, don't link** (optional) · **Continue**.
- **Rules:** pre-selects the given ids, else all CRITICAL rows; result `{action: continue, orderableValueIds}` →
  `PATCH /soap-note/:id/result-links {orderableValueIds}`; errors "Could not load results for this report", "This
  report has no results to choose", "Failed to update linked results".
- **Kit mapping:** `dialog` + checkbox list with `status` flags.

## Record grid engine (`app-generic-record-form`; older table twin `app-generic-array-form`)

The single component behind every list in Subjective, the Repeated BP table, the Assessment/Plan lists and the PHR
master lists. It is entirely **config-driven** (no per-list markup).

- **Config (per list):** `key` (array name on the parent), `idField`, `title`, `titleIcon(+FontSet)`,
  `titleLeading` (text before the title, e.g. "Avg 120/80"), `addButtonText`, `addMenuItems`, `hideAddButton`,
  `emptyMessage`, `columns[]`, `customHeaderButtons[]` (buttons, checkboxes or selects in the header, each with
  `showCondition`, `disabled`, `allowInReadonly`, colours), `customActions[]` (per-row icon actions with dynamic
  icon/tooltip/colour), `rowIconToggle` (e.g. BP pin), `freeze` (sticky first N columns), `layoutMode` (cards |
  table), card options (`cardTitleKey`, `cardCodeKey`, `cardSubtitleKeys`, `cardEllipsisKey`, `cardInlineKeys`,
  `cardFieldLayout` grid, `cardGridColumns` 12, `cardShowIndex`, `cardVariant`), `isOrderable` (drag reorder),
  `enableBulkDelete`, `enableSoftDelete`, `enableRemoveFromList`, `endDateField`, `isItemInactive`,
  `isItemReadonly`, `inactiveItemBackgroundColor`, `blockAddCondition` + `blockAddMessage`, `blockSaveCondition`
  (returns an error string), `blockSaveToastOnDoneOnly`, `isOptionDisabled`, `getDeleteConfirmation`,
  `updateItemAfterDelete`, `headerFilters`, `extendedRowFields`, `showDiagnosis` (order ↔ diagnosis linking),
  `showFavorite`, `onAutocompleteSelected`, `onFieldValueChange`, `mergeApiResponseObjectKeys`, `draftMode`.
- **Column types:** `text`, `number` (min/max), `select` (static `options` or `optionsKey` from parent options, or
  `resolveOptions(item)`; `preventDuplicates` + `allowDuplicateLabels`), `api-select`, `autocomplete`
  (`autocompleteType`: allergy, diagnosis, medication, lab test, provider…), `lookup-dialog` (opens a catalog lookup
  dialog; shows linked/retired indicators), `expandable-text` (`maxLength`), `date`, `datetime`, `precision-date`
  (with a precision select: Exact year / Exact month-year / Exact day-month-year / Approximately), `length` (number +
  Days/Weeks/Months/Years/Continue), `checkbox`, `status-badge` (clickable status chips), `readonly-text`, `group`
  (diagnosis group selector). Column options: `label`, `placeholder`, `required` (bool or function of the row),
  `requiredCondition`, `showCondition`, `disabled` (bool or function), `hidden`, `isMainField`, `widthClass`,
  `colSpan`, `gridRow`, `displayValue`, `fieldWarning`.
- **Editing & autosave:** **Add** appends an empty row (or first opens the lookup dialog when the main column is a
  `triggerOnAdd` lookup), expands it and focuses the first required field. A **new row is created** (`POST` via the
  list's `crudService.createPayload` + `create`) **150 ms after all required fields are filled and focus has left the
  row**; an incomplete new row whose required field is left empty is **discarded after 200 ms** (or saved anyway when
  it has several required fields and at least one is filled). Existing rows save on field commit (`PATCH /<resource>/:id`
  with the full row payload); while a row is saving further edits wait; a 409-style conflict shows the server's
  message as a toast. A required field that is cleared is restored with "<Label> is a required field and cannot be
  null". `blockSaveCondition` errors are toasted 150 ms after leaving the row (or only on "Done").
- **Delete:** row trash → **"Delete Confirmation"** — "Are you sure you want to delete "This Allergy"? This action
  cannot be undone." (friendly names: This Medical History / Family History / Surgical History / Social History /
  Allergy / Medication / Vaccination / Screening / Diagnosis / Differential Diagnosis / Problem List / Z Code /
  Repeated Vital / Lab Order / Imaging Order / Procedure Order / Vaccination Order / Referral; buttons Delete /
  Cancel, warn colour) or the config's custom confirmation → `DELETE /<resource>/:id`; soft
  delete / remove-from-list emit to the parent (PHR lists end-date items instead of deleting); **bulk delete mode**:
  selection column + select-all, "Delete (N)" → "Are you sure you want to delete N selected item(s)?" → deletes, toast
  "Successfully deleted N item(s)." (8 s, bottom centre) or "Failed to delete items. Please try again."; "Deleting...".
- **Reorder:** drag handle (when orderable) → reorders and `PATCH /<resource>/order` with the id list.
- **Draft mode:** a selection column of "keep" checkboxes per row (seeded from the draft manager), rows unticked are
  shown cleared; controlled-substance medications can require an explicit confirmation.
- **Other:** header filters with "Clear filter"; expand/collapse all cards (an "edit all" broadcast opens every card);
  row detail templates; favourites star (plan lists); diagnosis linking for orders ("Link Diagnoses (All)"; "Save at
  least one order before linking diagnoses."; "Diagnoses updated successfully"); medication safety indicators on
  lookup cells (plan — Part C); retired-catalog warnings.
- **Kit mapping:** **NEW: recordGrid** — see Reusable elements.

## Draft toggles (`app-draft-field-toggle`, `app-draft-group-toggle`)

- **When:** only while the note is showing an **AI draft** that the user must accept/trim (draft manager in the shell).
- **Field toggle:** a small pill checkbox next to a field label: ticked "Will be kept" (tooltip "Keeping this.
  Untick to clear it when you finish."), unticked "Will be cleared" (tooltip "Will be cleared when you finish the AI
  draft. Tick to keep it."). Hidden for empty fields unless `alwaysShow`. Unticked fields render struck/dimmed.
- **Group toggle:** pill on a section title (HPI, Physical Examination…): "All will be kept" (tooltip "Keeping all of
  <label>. Untick to clear the whole section."), indeterminate "Some will be cleared" ("Some of <label> will be
  cleared."), off "All will be cleared" ("All of <label> will be cleared when you finish."). Shown only when the
  group has draft content.
- **State:** stored by the draft manager (`PATCH /soap-note/:id/draft/selection {uncheckedKeys}`, `…/selection/all`
  — shell part).
- **Kit mapping:** **NEW: keepToggle** (field-level and group-level tri-state keep/clear pills for reviewing AI drafts).

## Expandable text input (`app-expandable-text-input`)

- A one-line textarea (2.325em) that **grows to fit its content while focused** and collapses on blur; **Enter is
  blocked** (single paragraph); scrolls itself into view inside the nearest scrolling container on focus; supports
  `placeholder`, `disabled`, `required`, `rows`, `maxlength`, `draftCleared` styling; emits focus/input/blur.
- **Kit mapping:** `field` (long text, auto-grow, compact) — a variant `autoGrow` of the kit field.

---

## Part B — Assessment & clinical decision support (visit-note editor) — part overview

> Part B of `soap-editor`. Code-only analysis (no browser). Every fact here is *(from code)* unless marked otherwise.
> Chunks: `OCRRVPYL` (assessment form, A&P container, dialogs, CPT selectors, Investigate tab), `XCOYHEMC`
> (verification store/badge/ring, suggestion & billable dialogs, differential panel, finalize gates),
> `3WZ3KC6U` (diagnosis API service, autocomplete, search dialog, linked-diagnoses dialog), `NPXJ4QQN`
> (list configs, grouping service, previews), `3BFUNYU5` / `UE222RQ6` (CPT panel, code card, CPT service,
> complexity reason dialog), `TSW4KXSJ` (verification API). Per-diagnosis orders/medications/plan items are
> documented in Part C's sections **"Plan — Orders"**, **"Plan — Medications"**, **"Plan — Favourites"**; AI
> interview steps (NP/RN steps, placement-decisions bar, to-be-decided bar, undo stack, multi-LLM dialogs,
> citations) are Part D's. The note shell (header, step host, preview panel, section nav, finalize dialog) is the
> parent's.

## Assessment & Plan tab (container) — `app-assessment-plan-form-interface`

- **Route / entry:** inside `/dashboard/visit-note`, tab **"Assessment & Plan"** of the note form. Which form tabs exist is
  decided by the note state (state helper `getSoapNoteFormTabs`):
  - `SOAPNOTE_PRECONSULT_INTERVIEW` / `SOAPNOTE_PRECONSULT_EDIT` → Subjective, Objective (no A&P tab).
  - `SOAPNOTE_CONSULT_EDIT_SOA` → Subjective, Objective, **Assessment & Plan** (active), Plan Instructions.
  - Plan edit (`SOAPNOTE_CONSULT_EDIT_SOAP`, `SOAPNOTE_CONSULT_PLAN_FINALIZED`): order-only note → **Plan** only; otherwise
    Subjective, Objective, **Assessment & Plan** (active), Info, Investigate.
  - Any other state → Subjective, Objective, Assessment & Plan, Info, Investigate (Subjective active).
- **Roles:** HP edits own notes; SA edits only with the super-admin bypass setting (subject to note-level read-only rules
  owned by the shell: closed note, audit read-only user `AUDIT_READ_ONLY_ACCESS`, note owned by another provider once past
  pre-consult, completed note not owned by user; order-only notes also editable with `EDIT_ORDER_ONLY_NOTE`).
  MA (nurse) works the pre-consult states, where this tab does not exist; if a nurse opens a consult note owned by a
  provider it is read-only. RC: read-only. `SOAPNOTE_EDIT_PROVIDER_FIELDS` ("isDoctor") additionally unlocks
  favourites in the assessment lists (SA passes every `hasPermission` check).
- **Purpose:** one place for the problem-oriented assessment and the plan: diagnoses grouped by bucket (DD groups,
  Problem List, Z codes) with their linked orders underneath, plus the plan narratives.
- **Layout:** a sub-tab strip (sticky "chrome") then one of three bodies:
  - Sub-tabs (computed): `["Assessment", "Plan", "Assessment & Plan"]` filtered by what the AI-draft manager allows:
    "Assessment" only when the assessment is shown *without* a plan; "Plan" when the plan is offered; "Assessment & Plan"
    when both. Typical consult: **Plan** and **A&P** (label `Assessment & Plan` is shortened to `A&P`). Order-only
    note: **Plan** only. A tab whose content is part of a pending AI draft shows a **"Draft"** badge.
  - Sticky chrome (shown when the current sub-tab is not A&P and there is more than one tab, or on Plan): segmented
    tabs; on Plan (editable) a **Link** hover-menu and **Bulk delete** button; when bulk delete is active: **Cancel** and
    **Delete** (with selected-count badge, `aria-label` "Delete N selected", disabled at 0); medication-safety widget
    (from the plan form) when the plan has medications to check.
  - Body: Assessment → assessment form (lists layout); Plan → plan form only; A&P → assessment form in **grouped**
    layout with the plan form embedded (`groupByDiagnosis = true`).
- **Actions:**
  - Sub-tab click → switch body; exits bulk delete; scrolls the preview panel to "plan" or "assessment".
  - **Link** menu (Plan sub-tab, hidden for order-only notes): "Link unlinked orders" (icon add_link), "Link all orders"
    (icon autorenew) — both disabled while a link run is in progress. See *Link ICD-10s with Plan*.
  - **Bulk delete** → enters multi-select delete mode on the plan (blocked while reviewing an AI draft).
- **States:** default sub-tab is A&P (Plan for order-only). Focus requests from the preview ("click a line in the
  preview → highlight the field") switch to the right sub-tab and reveal the row (expanding the diagnosis section).
- **Rules:** `combinedViewActive` is published to a view service so other parts (preview, section nav) know the
  combined view is showing.
- **UX notes:** three overlapping ways to see the same data (Assessment-only list, Plan-only list, combined A&P) with
  labels that change ("A&P"), sticky toolbars that stack (toolbar 52 px, +36 px when the med-safety widget shows).
- **Kit mapping:** sub-tabs → `tabs` (segmented, with badge); Link menu → NEW **hoverMenuButton**; bulk delete bar →
  NEW **bulkSelectionBar**.

---

## Assessment form — combined A&P (grouped) layout — `app-assessment-form-interface` (`layout="grouped"`)

- **Route / entry:** A&P sub-tab of the Assessment & Plan tab.
- **Roles:** as container. Read-only mode hides every add/delete/menu control; text areas disabled.
- **Purpose:** problem-oriented charting: each diagnosis section shows its diagnoses as cards with the orders linked
  to them; unlinked orders sit above; plan narratives below.
- **Layout (top → bottom):**
  1. **Toolbar** (sticky): expand/collapse-all icon button (tooltip "Expand all" / "Collapse all", icons
     unfold_more/unfold_less); view segment tabs (Assessment / Plan / A&P with "Draft" badge, when >1 view);
     **Link** hover-menu (label "Link", icon link; items "Link unlinked orders", "Link all orders"); **Bulk delete**
     (tooltip "Bulk delete diagnoses and orders") → **Cancel** / **Delete (n)**; **Diagnosis** primary hover-menu
     (icon add, aria-label "Add Diagnosis") with items "Add from search" (search), "Add from favorites" (star; only
     if not read-only and user is a provider), "Add from master list" (list_alt; only if master-list logic is enabled,
     note has an assessment and a patient id); disabled during bulk delete, while a diagnosis is being added, or when the
     assessment record does not exist yet. Medication-safety widget (from plan form) under the toolbar.
  2. **Section nav pills** (`app-soap-section-nav`): Unlinked, Differentials (hidden on well visits), Problem List,
     Z Codes, Immediate Actions, Education, Follow Up, Comments — each pill shows a dot (content / empty); click
     scrolls the form and the preview (Unlinked/Immediate Actions/Education/Follow Up scroll the *plan* preview).
  3. **Unlinked orders** block (plan form's "unlinked" group; Part C).
  4. Empty state when no diagnosis exists: icon medical_information + "No diagnoses yet. Add one to start linking
     orders to it; unlinked orders are listed above."
  5. **Diagnosis sections** ("nodes"), in this order: one per DD group (`DD Group N`, subtitle = provider's group
     name, tinted with the group colour), then "Differential — No group" (ungrouped DDs), "Problem List", "Z Codes".
     Hidden on well visits: all DD nodes. Section header: chevron (tooltip Expand/Collapse), badge **DD** (blue) /
     **PL** (amber) / **ZCODES** (green), title, subtitle, count bubble (tooltip "N diagnosis"/"N diagnoses"), delete
     group icon (DD groups only; tooltip "Delete this group"), "Diagnosis" add bar (aria-label "Add Diagnosis to this
     group"; items as the toolbar menu minus "master" for Z codes), drag handle (DD group header can be dragged onto
     the delete drop zone). Body: the bucket's record form (cards) filtered to that group, each card with an
     **"Add order"** hover-menu (aria-label "Add an order linked to this diagnosis"; one item per plan order section,
     labels from the plan config — Part C) and the diagnosis' linked orders (rendered by the plan form, Part C).
  6. **Plan narratives** (each a card with icon + title + draft toggle + textarea; edits route to the plan form):
     Immediate Actions (flash_on; rows 4; draft path `plan.immediateActions`), Patient Education (school; rows 4;
     `plan.education`), Follow Up (event; rows 4; `plan.followUp`), Additional Comments (comment; rows 6; field
     `comments`, no draft toggle).
  7. **To Be Decided** section (see below) + floating banner.
- **Data shown per diagnosis card** (config-driven card of `app-generic-record-form`): title = name, code chip =
  ICD-10 (green when billable, red when not), quick-select = **Action Plan** dropdown, ellipsis text = reasoning,
  grid fields (see the list tables below), "Linked to catalog" / "Linked to retired catalog entry" indicator.
- **Actions:** add (search / favourites / master list), per-section add (pre-fills the DD group number), delete (row
  trash, bulk delete, or drag a row/group onto the delete drop zone), move between buckets (row arrows, see lists),
  change action plan / verification status / likelihood / risk / DD group / reasoning (autosave), add order to a
  diagnosis, link orders (AI), expand/collapse.
- **States:** `Loading...` overlay with spinner while the facade is busy (move/import operations); draft-review mode
  disables bulk delete; read-only hides all mutators.
- **API:** see *Diagnosis API* below (create/update/delete per row) and *Link ICD-10s with Plan*.
- **Rules:**
  - Each order belongs visually to the **first linked diagnosis** (lowest `orderNo` among the order's diagnoses); an order
    with no link (and no external diagnosis) is "Unlinked". To-be-decided items never anchor orders.
  - Diagnoses whose action is one of TREAT, INVESTIGATE, INVESTIGATE_AND_TREAT, CONTINUE_SAME, GENERATE are "in PDF"
    (appear in the preview/PDF and are emitted as the visit's ICD-10 codes to CPT/billing); "No Action" items are
    charted but not billed.
  - Deleting a diagnosis unlinks it from every order (and clears an order's external diagnosis if it matches);
    renaming/recoding a diagnosis propagates the new name/code into the orders' link snapshots.
  - Grouped layout removes per-table header buttons (Verify/Import/Export/Auto Arrange/Relink) — those exist only in
    the lists layout.
- **UX notes:** extremely dense (toolbar + pills + nested cards + nested orders); two "add" entry points per section;
  drag-to-delete is hidden knowledge; "Draft" badges and draft toggles mix AI-review state into normal editing.
- **Kit mapping:** sections → `accordion` (several open, tinted headers, count badge); cards → `card` (horizontal,
  compact) + `field`; pills → NEW **sectionNavPills** (scroll-spy chips with content dots); add menus → NEW
  **hoverMenuButton**; empty → `emptyState`; status chips → `status`.

---

## Assessment form — lists layout (Assessment sub-tab, assessment-for-plan dialog)

- **Route / entry:** "Assessment" sub-tab (when the plan is not offered, e.g. `SOAPNOTE_CONSULT_EDIT_SOA`), and inside
  the *assessment-for-plan dialog*.
- **Layout:** section nav pills (Differential [not on well visits], Problem List, Z Codes) → form with three tables
  (cards) in this order: **Differential Diagnosis** (not on well visits), **Problem List (Known)**, **Preventive /
  Administrative** (Z codes), then the **To Be Decided** block. Each table has a title with icon, header buttons, an
  "add" menu and an empty message.

### Differential Diagnosis table (`diffDiagnoses`, type `DIFFERENTIAL`)

- Title "Differential Diagnosis" (icon science); add button "+ Add Differential Diagnosis"; empty "No differential
  diagnoses added yet"; bulk delete and soft delete enabled; favourite star (providers only).
- **Add menu:** "Add from search", "Add from favorites", "Add from master list" (when master logic enabled and import
  allowed).
- **Header buttons:**
  | Button | Icon / colour | Tooltip | Shown when | Does |
  |---|---|---|---|---|
  | Verify Diagnoses & Codes | search, green | "Search and update ICD10 codes for all diagnoses" | not a well visit | AI code verification flow (below) |
  | Import | download, sky | "Import from Master ICD-10 List" | master logic on + import allowed | master-list import into DD |
  | Export | upload, sky | "Export Differential Diagnosis to Master ICD-10 List" | master logic on + any DD has an action | export dialog |
  | Auto Arrange | sort, orange | "This will arrange differential diagnoses by group number (ascending) and then by likelihood percentage (descending) within each group." | the list is out of group/likelihood order | sorts, saves order (`PATCH /diagnosis/order`), toast "Differential diagnoses have been arranged by group number and likelihood percentage." |
  | Relink All (group "Link ICD-10s with Plan") | autorenew | "Re-run diagnosis matching across EVERY plan order and replace its links with the result. An order the AI cannot justify is left unlinked." | plan has orders | AI relink (confirm) |
  | Link only unlinked orders (same group) | add_link | "Run diagnosis matching only for plan orders that carry no diagnosis yet. Links that already exist are left untouched." | plan has orders | AI link |
- **Fields:**
  | Label | Control | Req. | Validation / rules | Options | Default |
  |---|---|---|---|---|---|
  | Diagnosis | lookup dialog (click opens ICD-10 search; "Click to search and select"; opens automatically on add) | yes (main field) | linked to global diagnosis catalog (`globalDiagnosisCatalogId`); shows "Linked to catalog" indicator + linked details "name (code)" | ICD-10 catalog | — |
  | ICD-10 Code | lookup dialog ("Click to select") | no | chip green/red from catalog `isBillable`; on blur → `GET /diagnosis/check-billable/:code`; empty code = invalid | catalog | — |
  | Action Plan | select (quick-select on card) | no | V2 notes hide "Continue Same" | Treat (#1D4ED8), Investigate (#B45309), Investigate & Treat (#6D28D9), Continue Same (#15803D), Monitor (#0E7490); placeholder "No Action" | null |
  | Verification Status | select | no | **Confirmed is hidden** unless already Confirmed; choosing **Ruled out** on a diagnosis linked to orders asks to confirm and then unlinks the orders | Unconfirmed, Provisional, Differential, Confirmed, Ruled out (`REFUTED`) | null |
  | Likelihood (%) | number | no | min 0, max 100 | — | — |
  | Risk (%) | number | no | min 0, max 100 | — | — |
  | DD Group | group selector | no | groups 1..n | existing groups (+ named labels) | null |
  | Reasoning | expandable text ("Reasoning") | no | — | — | — |
- **Row actions:** "Move to Problem List" (arrow_downward, purple). When likelihood ≥ 90 % the arrow pulses (filled
  purple) with tooltip "High likelihood (N%) — move to the Problem List".
- **Row colour:** background tinted by DD group colour (5 pastel colours cycling by group number: blue `#dbeafe`,
  green `#d1fae5`, amber `#fef3c7`, purple `#e9d5ff`, pink `#fce7f3`).

### Problem List (Known) table (`patientProblems`, type `PAST`)

- Title "Problem List (Known)" (icon history); add "+ Add Problem (Known)"; empty "No problem list (known) added yet";
  favourite star (providers).
- **Header buttons:** Verify Diagnoses & Codes (**only on well visits**), Import ("Import from Master ICD-10 List"),
  Export ("Export to Master ICD-10 List"; allowed even in read-only, disabled for audit read-only users), Relink All,
  Link only unlinked orders.
- **Fields:** Problem (lookup, required), ICD-10 Code (lookup), Action Plan (Treat / Investigate / Investigate & Treat
  / Continue Same; "No Action"), Current Status (select: Active, Resolved, Chronic, Improving, Worsening, Stable),
  Verification Status (Provisional and Differential **hidden** unless already set; Ruled out → unlink confirm),
  Reasoning (expandable text "Clinical evidence"). Card meta keys: status, reasoning.
- **Row action:** "Move to Differential Diagnosis" (arrow_upward, amber) — hidden on well visits; opens *Select group*.

### Preventive / Administrative table (`zCodes`, type `ZCODES`)

- Title "Preventive / Administrative" (icon medical_services); add "+ Add Preventive / Administrative"; empty "No Z
  codes added yet"; add menu "Add from search", "Add from favorites" (no master list).
- **Fields:** Name (lookup, required; search restricted to ICD-10 chapter Z), ICD-10 Code (lookup), Action Plan (only
  option **Generate**, colour = app header colour; placeholder "No Action"), Specifics (expandable text; placeholder
  "Comma-separated names (e.g., vaccines, tests)").

### To Be Decided block (`patientProblems` with type `TOBEDECIDED`)

- Shown only when such items exist (the AI assistant parks uncertain items here). Title "To Be Decided" (help_outline);
  no add/edit buttons; bulk + soft delete; empty "Nothing to decide".
- **Fields (read-mostly):** Name (text "Diagnosis"), ICD-10 Code (text), Current Status (Active…Stable), Reasoning.
- **Row action "Move To"** menu with two groups: **Differential Diagnosis** (No Action + Treat/Investigate/Investigate &
  Treat/Continue Same/Monitor) and **Problem List** (No Action + Treat/Investigate/Investigate & Treat/Continue Same).
  On well visits only the Problem List group; on V2 notes "Continue Same" is removed. Choosing an option moves the
  item, sets the action and clears likelihood/risk.
- **Floating banner:** when the block is scrolled off-screen, a fixed pill "N items pending in To Be Decided"
  (help_outline) appears under the sticky headers; click / Enter scrolls to the block.
- **Rules:** TBD items **block plan generation and finalisation** (see gates).

### Shared rules for the three lists

- **Moving between buckets** (`PATCH /diagnosis/:id`):
  - DD → PL: `{ type: PAST, diagnosisVerificationStatus, groupNumber: null, orderNo: last+1 }`; Provisional/Differential
    status is cleared.
  - PL/TBD → DD: opens *Select group* (skipped when 0–1 groups), then `{ type: DIFFERENTIAL, groupNumber, orderNo,
    diagnosisVerificationStatus }`; Confirmed status is cleared.
  - TBD → PL: `{ type: PAST, groupNumber: null, orderNo, action? , likelihood: null, risk: null }`.
  - In **addendum mode** moves are applied locally and the "save blocked" notice is raised (saved with the addendum).
- **Delete** (row trash): confirm "Delete Confirmation" — `Are you sure you want to delete "This Differential
  Diagnosis"? This action cannot be undone.` (label per list: This Diagnosis / This Differential Diagnosis / This
  Problem / This Z Code). If the diagnosis is linked to orders the message becomes "{name} is linked to the following
  orders.\n{Labs/Medications/…: - item}\nDo you want to delete it anyway?". `DELETE /diagnosis/:id`; error toast = server
  message or "Error deleting {list}".
- **Drag-to-delete** (row or DD group header onto the delete drop zone): same linked-orders confirmation, then the row
  disappears and an **undo toast** "Deleted “{label}”. Undo?" shows for **10 s**; the delete is committed when the toast
  expires, on page unload, or before finalising; Undo restores the row in place. Up to 4 undo toasts stack.
- **Delete DD group:** confirm title "Delete DD Group N", message "This removes DD Group N and all K diagnosis/es in
  it:\n• name…\n[Orders linked to these diagnoses will be unlinked, not deleted.]\nThis action cannot be undone.",
  buttons "Delete group" / "Keep" → `POST /diagnosis/delete-many { ids }`; groups are renumbered 1..n afterwards.
- **Text-field autosave:** assessment text fields (comments, overallHealthSummary, wellVisitSummary,
  patientConsultSummary) debounce (global debounce setting) then `PATCH /assessment/:assessmentId { field }`; blur
  saves immediately. Row fields save through the generic record form (create on first save, then
  `PATCH /diagnosis/:id`).
- **Well-visit consistency:** opening a well visit that still holds DD rows clears them (client-side) — differential is
  not used on well visits.
- **ICD-10 code emission:** after every list change the form emits the set of billable-candidate codes (rows with a code
  and an action in TREAT/INVESTIGATE/INVESTIGATE_AND_TREAT/CONTINUE_SAME/GENERATE, not draft-unchecked/deleted) to the
  CPT/billing components.
- **Cards "Edit all / View all":** a user preference (`soapCardsMode` = EDIT_ALL | VIEW_ALL) switches every card between
  edit and view; per-row delete icons are hidden in View-all mode; AI generation flips to Edit-all.
- **Spelling:** inputs are scanned against the note's spelling annotations; flagged words get an overlay highlight and
  a popover "Spelling Suggestions — Suggestions for "word":" with suggestion buttons, "No suggestions found",
  "Loading..." (component `app-spelling-suggestions-popover`, Part A documents it in detail).
- **UX notes:** Problem List verification options silently disappear (Provisional/Differential) and DD can never be
  Confirmed in-row — users must "move" instead; two independent ICD-code validations (row blur check vs. finalize bulk
  check) can disagree; Verify button location changes with visit type.
- **Kit mapping:** each table → `dataTable` (cards variant) with `field`s; Action Plan → `choice` (pills/select with
  colours); verification → `status` + select; likelihood/risk → `field` (number, %) — **NEW: percentField** optional;
  DD group → NEW **groupSegmentedControl**; Move To → hover menu; undo toast → NEW **undoToastStack**.

---

## Add Diagnosis — type chooser — `app-add-diagnosis-type-dialog`

- **Route / entry:** toolbar "Diagnosis → Add from search" (grouped layout), "Add from favorites" and "Add from master
  list" (as "Choose list" step), assessment lists.
- **Purpose:** step 1 of 2 — choose the bucket for the new diagnosis.
- **Layout:** header (title + subtitle + close ×), a vertical list of choice cards (badge, title, description,
  chevron).
- **Fields / options:**
  | Choice (bucket) | Badge (colour) | Title | Description | Shown when |
  |---|---|---|---|---|
  | diffDiagnoses | DD (blue) | Differential Diagnosis | Working diagnosis with likelihood & risk scores | not a well visit |
  | patientProblems | PL (amber) | Problem List | Confirmed ongoing problem or condition | always |
  | zCodes | ZCODES (green) | Z-Code | Encounter reason, prevention, or social context | always (except master-list target chooser) |
- **Titles used:** "Add Diagnosis" / "Step 1 of 2 — Choose type" (default), "Add from Favorites" / "Step 1 of 2 — Choose
  type", "Import from Master List" / "Choose list", "Export to Master List" / "Choose list".
- **Actions:** click a card → returns the bucket; × → cancel. Width 440 px, autofocus first tabbable.
- **Kit mapping:** `dialog` + `choice` (cards with badges) — matches kit "choice" professional tier.

## Diagnosis search dialog — `app-generic-search-select-dialog` configured for ICD-10

- **Route / entry:** step 2 of "Add Diagnosis", clicking a Diagnosis / ICD-10 Code lookup cell of a row, adding a row
  whose main field "triggers on add".
- **Purpose:** search the ICD-10 catalog and pick one code.
- **Layout:** title; optional "Current" card (Name, ICD-10 of the row being edited); search bar (search icon, input,
  inline spinner while fetching); results shell (min 280 px, max 60 vh, scroll) with a sticky-header table; footer
  **Cancel**.
- **Fields:** search input — placeholder "Search by name or ICD-10 code" (Z-code mode: "Search Z codes (ICD-10 chapter Z
  only)"); initial query = the row's current name or code; debounce 250 ms; min 2 characters.
- **Data shown:** columns **ICD-10 Code**, **Name**, **Billable** (pill "Yes" / "No" / "Unknown"); billable rows tinted
  green, non-billable red; first row pre-selected.
- **States:** "Loading..." (first load), hint " Type at least 2 characters to search. ", empty "No matches found." (Z:
  "No Z codes found."), error " Search is unavailable right now. Please try again. ", optional empty-action button (not
  used for diagnoses).
- **Keyboard:** ↑/↓ move selection, Enter picks, Esc/Cancel closes.
- **Titles:** "Add Diagnosis" / "Edit Diagnosis" / "Add Z Code" / "Edit Z Code". Size 980 px × max 85 vh.
- **API:** `GET /diagnosis/search?query=…[&zCodesOnly=true]` → `[{ _id, icd10Code, description, isBillable,
  globalDiagnosisCatalogId, score }]`.
- **Rules:** after a pick the row gets name, code, billable flag and catalog link; the code is re-validated (billable
  check) and the row saved on blur; a brand-new pick creates the diagnosis (`POST /diagnosis`), toast "Diagnosis added".
- **Kit mapping:** `dialog` + `combobox` (professional: highlighted results table, keyboard, empty/error states) —
  generic **NEW: searchPickerDialog** (search-in-dialog with tabular results) reused for drugs, labs, providers.

## Inline diagnosis autocomplete — `app-diagnosis-autocomplete`

- **Route / entry:** external-diagnosis cell of *Manage Linked Diagnoses*; other inline diagnosis inputs.
- **Fields:** text input (placeholder "Search diagnosis..."), dropdown overlay under the input.
- **Behaviour:** search only after the user types (≥ 2 chars, 300 ms debounce, distinct), not for the initial value;
  dropdown rows "description — code"; states "Searching...", " No diagnoses found "; keyboard ↑/↓/Enter/Esc; select sets
  the text to the description and emits `{ description, icd10Code, isBillable, globalDiagnosisCatalogId }`; blur emits
  the typed name (100 ms delay so a click on the list still registers). `GET /diagnosis/search`.
- **Kit mapping:** `combobox`.

## Select group dialog — `app-select-group-dialog` (+ `app-group-segmented-control`)

- **Entry:** moving a Problem List / TBD item into the Differential when there are ≥ 2 DD groups.
- **Layout:** "Select a group for **{diagnosis name}**", segmented control of group numbers (with provider group names
  as labels and an "add new group" segment), error "Please select a group" when required and empty; actions **Cancel**
  / **OK** (OK disabled until a group is chosen when several exist). 320 px, cannot be closed by clicking outside.
- **Rules:** 0 groups → group 1 used directly; 1 group → used directly (no dialog); "add new group" = max + 1.
- **Kit mapping:** `dialog` + `choice` (segmented) → NEW **groupSegmentedControl**.

## Differential group edit dialog — `app-diagnosis-group-edit-dialog`

- **Entry:** group header edit (feature currently switched off by a build flag, see Rules) and right after "add group".
- **Layout:** title = group name or "Differential group N"; hint "Name the presenting problem this group answers - not
  a diagnosis." (+ when details are required: "The details are what the assistant is told about it; the name is
  yours and stays as written."); fields; "In this group:" member chips; actions **Cancel** / **Save**.
- **Fields:**
  | Label | Control | Required | Validation | Placeholder |
  |---|---|---|---|---|
  | Name * | text | yes | maxlength 191, trimmed non-empty | "e.g. Chronic diarrhea with weight loss and joint pain" |
  | Details | textarea (3 rows) | only when `requireDetails` (else "(optional)") | maxlength 1000 | "Onset, course, key associated symptoms" |
- **API:** `PATCH /diagnosis/assessment/:assessmentId/groups/:diagnosisGroupId { name, details }` (if the group has no
  id yet, a member diagnosis is first patched with its group number to materialise the group).
- **Rules:** names matching "Differential group N" count as unnamed (the UI then shows "DD Group GN").
- **Kit mapping:** `dialog` + `field` ×2 + chips (`multiple`, read-only).

## Hover menu button — `app-ap-hover-menu`

- Generic button with label, optional icon, caret; variants primary / secondary / bar; opens on hover (10 ms) or
  click, closes on leave/Esc/outside click; items have icon, label, disabled; emits `{ key, origin }`. Used for
  "Diagnosis", "Link", "Add order". Kit: **NEW hoverMenuButton** (menu button with hover-intent + keyboard).

---

## "Verify Diagnoses & Codes" (manual AI code verification)

- **Entry:** header button **Verify Diagnoses & Codes** on the Differential table (sick visit) or the Problem List table
  (well visit) — lists layout only.
- **Roles:** anyone who can edit the assessment (button is not permission-gated beyond edit mode).
- **Purpose:** ask the AI + catalog search to propose the right ICD-10 code (and canonical name) for every diagnosis,
  then let the clinician pick replacements.
- **Flow (from code):**
  1. If any of the three tables still has unsaved rows → warning toast "Diagnoses are being saved, trying again in 5
     seconds..." and an automatic retry after 5 s.
  2. Collect rows: DD + PL + Z codes (well visit: PL + Z codes). None → error toast "No diagnoses found to search". No
     note id → "Visit note ID is required".
  3. AI progress overlay "Verifying Diagnoses & Codes..." (estimated 10 s, status type "diagnoses", cancellable) while
     `POST /soap-note/:id/search-clinical-items { entityType: "diagnosis", items, useLLM: true, llmModel, searchMode:
     "combined" }` runs.
  4. Rows with no candidates are dropped; none left → "No ICD10 codes found for any diagnoses". Otherwise the
     **Clinical selection dialog** opens.
  5. On confirm, changed rows are patched and merged back; success dialog "Diagnoses Updated" / "ICD10 codes have been
     updated successfully". Error → "Error searching for diagnoses. Please try again."
- **Kit mapping:** button → `field`-less action; overlay → NEW **aiProgressOverlay** (timed progress with cancel and
  info cards; shared with all AI generations).

### Clinical selection dialog — `app-clinical-selection-dialog`

- **Purpose:** per diagnosis, choose the replacement code from ranked candidates. Generic: also used for medications
  ("Select Medications & Codes") and labs (Part C) via `config`.
- **Layout:** sticky header (title "Select Diagnoses & Codes"; subtitle "Ranked by multi-model consensus" when consensus
  data exists; **Expand All / Collapse All** toggle); legend row; accordion of diagnosis panels (all may be open); sticky
  footer **Cancel** / **Confirm** (shows "Updating..." while saving).
- **Legends:** consensus mode — "Level 1 — 4/4 models" (verified icon), "Level 2 — 3/4" (stars), "Level 3 — 2/4"
  (star_half), "Level 4 — 1/4" (star_outline). Vector mode — dots "Good (80%+)", "Moderate (65–79.9%)", "Weak (<65%)".
- **Panel header:** original name, original code (red when the original code is found and not billable), arrow,
  "Replaced by" + new name + new code (red when not billable) **or** "Keep Original".
- **Panel body (table):** columns **Replace By** (check_circle when chosen / radio circle), **Consensus** (badge icon +
  "n/4", tooltip "Level L — N models agree: model list"), **Diagnosis** (description + badges "AI", "Vector", "Exact
  Code", "Exact Match"; name-match highlighted), **ICD10 Code** (green billable / red non-billable; code-match
  highlighted), **Billable** ("Yes" / "No" / "-"). Row tooltip combines consensus and vector text: "Good|Moderate|Weak
  match — vector similarity: NN.N% (cosine distance: 0.xxxx). Higher similarity is better." Non-billable rows tinted.
  Empty: "No ICD10 codes found for this diagnosis". **Show More** (loads 10 more via `GET
  /diagnosis/searchv2?query=&limit=10&offset=`; "Loading...") — disabled in consensus mode.
- **Auto-selection:** consensus mode → first Level-1 billable candidate, else first Level-1, else top result; otherwise →
  the billable candidate whose description equals the diagnosis name. Clicking the selected row again deselects it
  (= keep original).
- **Sorting:** consensus → level asc, vector similarity desc, billable first; otherwise → AI results first, then exact
  name matches.
- **Confirm:** if any row is replaced (diagnosis mode) → *Diagnosis replacement confirm* dialog; then
  `PATCH /diagnosis/:id { name, icd10Code, generationMethodUpdateSource: "VERIFICATION" }` for each replaced row
  (errors per row are swallowed → row marked not updated). No replacement → closes with no changes.
- **Kit mapping:** `dialog` (full) + `accordion` + `dataTable` with radio rows + `status` badges + `meter` (consensus) —
  pattern **NEW: candidateReviewDialog** (per-item ranked suggestions with accept/keep, confidence legend).

### Diagnosis replacement confirm — `app-diagnosis-replacement-confirm-dialog`

- Title "Confirm Diagnosis Replacements"; intro "The following diagnoses will be replaced:"; one row per change:
  "Original:" name + code chip → "New:" name + code chip; footer text "Do you want to proceed with these
  replacements?"; buttons **Cancel** / **Confirm**. 700 px, not dismissible by backdrop.
- Kit: `dialog` + `facts` (before/after list) → NEW **diffList** (before → after rows).

---

## Automatic ICD-10 verification (assistant) — store, coordinator, badge, ring, dialogs

- **Purpose:** after the AI assessment of the interview step produces diagnoses, every diagnosis name is checked
  against the ICD-10 catalog in the background; each row then carries a **verification badge**, the header shows a
  **progress ring**, and leaving the step asks the clinician to review what is not certain.
- **Where shown:** interview step (`app-np-step1`, AI differential panel — Part D), multi-LLM assessment views and the
  diagnosis cards in `app-differential-diagnosis` / `app-diagnosis-item` (below).
- **Enablement:** off when the global setting `disableDiagnosisVerification` is true; otherwise follows the user's AI
  setting **Auto Verification** (`getAutoVerification`). Ring tooltip when off: "Verification is off — turn on Auto
  Verification in AI settings".
- **Trigger:** when the assessment call finishes successfully, wait **5 s** of quiet (any new assessment run cancels the
  timer and any in-flight check), then verify. The automatic run only happens when the AI assessment reported a numeric
  auto-conclude confidence (`autoConcludePercent` ≥ 0); otherwise only the ring click or the leave-step gate starts a
  check.
- **Request:** `POST /diagnosis-verification/verify { diagnoses: [{ id, name, icd10Code? }], soapNoteId, recheckAll }`.
  Items: names ≥ 2 characters, de-duplicated; skips rows already linked to the catalog or verified in this session
  unless the code is non-billable or "check again" (`recheckAll`) was requested.
- **Response (shape):** `resolved[] { inputName, inputIcd10Code, inputIsBillable, matchedName, matchedIcd10Code,
  isBillable, level (1 Certain | 2 Probable), confidencePercent, resolvedBy, agreement { agreed, outOf, panelSize },
  madeBillableByAi { fromIcd10Code, fromName, evidence } }`, `unresolved[] { name }`, `persistedLinks[] { diagnosisId,
  globalDiagnosisCatalogId, globalDiagnosisCatalog }`, `removedDiagnosisIds[]`.
- **Effects:** Certain matches are applied in place (name, code, `verificationConfidencePercent`, billable) and the
  catalog link from `persistedLinks` is attached; Probable → status *suggested*; unresolved → *unresolved*; ids in
  `removedDiagnosisIds` are removed from the assessment. On error/cancel all "verifying" rows go back to *not
  verified*.
- **Status model** (`not-verified | verifying | verified | suggested | unresolved`):
  | Status | Icon | Badge label | Colours | Default tooltip | Clickable |
  |---|---|---|---|---|---|
  | verifying | sync (spinning) | "Verifying" | blue `#e8f0fe`/`#1a73e8` | "Checking this diagnosis against the ICD-10 database" | no |
  | verified | check_circle | **the matched code** (else "Verified") | green `#e6f4ea`/`#1e7e34` | "Verified against the ICD-10 database" | only if non-billable (opens billable options) |
  | suggested | lightbulb | "Suggestion" | amber `#fff4e5`/`#b26a00` | "A likely match was found — review before applying" | yes (opens suggestion dialog) |
  | unresolved | help_outline | "No match" | red `#fdecea`/`#b71c1c` | "No ICD-10 match could be found for this diagnosis" | no |
  | not-verified | schedule | "Not verified" | grey `#f1f3f4`/`#5f6368` | "Not yet checked against the ICD-10 database" | no |
  Non-billable verified badges are red with a green icon.
- **Badge hover card** (opens after 120 ms; `app-diagnosis-verification-badge`): code chip (green/red) + name; previous
  name struck through (when the match renamed it); status line or **mechanism** (how it matched): "Cached", "Name
  matched (Exact)", "Name matched (Very close)", "AI matched (RAG)", "AI matched", "AI suggestion", "Chosen by you",
  optionally " — X of Y models (Z did not respond)"; "Made billable by AI — was CODE (name), which cannot be billed. The
  visit record already had the missing detail. “evidence”"; warning "Non-billable — this code needs more detail before it
  can be billed"; hint "Click to review this suggestion" / "Click to see the billable codes under this one" or the lock
  reason (e.g. "Assessment call in progress - codes can be checked once it finishes").
- **Billability questions:** suggested interview questions tagged **"Billable Specificity"** are sorted to the top of the
  question list and flagged as billability items; the request can carry `nonBillableDiagnoses` (verified non-billable
  name + code) so the AI asks for the missing specificity — in the current code that list is always sent empty and
  such questions are filtered out of the "current items" (feature appears unfinished; Part A/D own the question list).
- **Kit mapping:** badge → `status` (pill with icon + rich tooltip) → NEW **verificationBadge**; hover card → NEW
  **richTooltip/hoverCard**.

### Verification progress ring — `app-verification-progress-ring`

- 28 px circular button in the assessment panel header: ring fills with progress while verifying (blue, "breathing"
  animation), amber with the **count of unverified** rows when idle, green tick when everything is verified.
- Progress is estimated client-side: estimate = max(2.5 s, 1.8 s + 2.6 s × number of diagnoses), curve 96 % ×
  (1 − e^(−2.4·t/estimate)), snaps to 100 % on completion; the per-diagnosis time is learned (moving average 0.4).
- Tooltips: "Verifying against the ICD-10 database — N to go"; "All N verified against the ICD-10 database — click to
  check again"; "Nothing to verify"; "N of M not verified yet — click to check now"; off message (above); lock reason.
- Click → verify now (with `recheckAll` when everything is already verified). Disabled while locked.
- Kit: `meter` (ring variant) + button → NEW **progressRingButton**.

### Suggested ICD-10 match dialog — `app-diagnosis-suggestion-dialog`

- **Entry:** click a *Suggestion* badge.
- **Layout:** lightbulb header "Suggested ICD-10 Match" / "This is a likely match, not a certain one. Review before
  applying."; compare row: **Current** (name, code + " · Billable"/" · Not billable" or "no code") → **Suggested**
  (name, code + billable suffix); details: "How it matched" (mechanism text), "Confidence" (N%); buttons **Keep current**
  / **Apply suggestion**.
- **API:** apply → `PATCH /diagnosis/:id { name: matchedName, icd10Code: matchedIcd10Code, verificationConfidencePercent,
  generationMethodUpdateSource: "VERIFICATION" }`; the response's catalog link is merged; failure only logs.
- Kit: `dialog` + NEW **diffList** (current → suggested) + `facts`.

### Billable options dialog — `app-billable-options-dialog`

- **Entry:** click a verified-but-non-billable badge.
- **Layout:** header (error icon) "Choose a billable code" + subtitle "CODE name cannot be billed as coded" + ×; list of
  billable child codes (code chip green + name + chevron); "Showing N of M. K more exist in this family." footer note;
  button **Keep the current code**.
- **States:** "Looking up the codes under CODE…", "Could not load the billable codes. Close and try again.", "CODE has
  no billable codes beneath it — a different diagnosis is needed."
- **API:** `GET /diagnosis-verification/billable-alternatives/:code` → `{ options: [{ icd10Code, name }], total }`;
  choose → row renamed/recoded, marked "Chosen by you" (verified), `PATCH /diagnosis/:id { name, icd10Code,
  generationMethodUpdateSource: "VERIFICATION" }`.
- Kit: `dialog` + list of selectable rows (`dataTable` compact) → part of NEW **candidateReviewDialog**.

### Diagnoses-need-review gate — `app-unverified-diagnoses-dialog`

- **Entry:** leaving the interview step (assessment → next step) when verification is enabled. If a check is running
  the step change is blocked; if rows were never checked a check runs first.
- **Layout:** header (icon rule) "N diagnosis/diagnoses need(s) review"; subtitle — when some matched codes are
  non-billable: "K matched code(s) cannot be billed. Review these before continuing, or fix them in the Assessment
  step." else "These were not matched with certainty. Apply a suggestion, or continue and fix them in the Assessment
  step."; one row per diagnosis: name, status pill ("Suggestion available", "No catalog match", "Not verified",
  "Verifying", "Verified"), "Not billable" pill; suggestion line "↳ CODE name" + **Apply** → "Applied"; for non-billable:
  **Choose a billable code** expands an inline alternatives list (same states as the billable dialog, "Showing N of M.")
  → chosen line "✓ CODE name — Will be applied"; footer **Back to interview** / **Continue anyway**; × dismisses (stays).
- **Result:** applied suggestions and chosen alternatives are persisted (same PATCHes as above); Continue proceeds to
  the next step even if items remain unverified.
- Kit: `dialog` + checklist rows → NEW **reviewChecklistDialog**.

---

## Diagnosis card & differential panel (assistant views) — `app-diagnosis-item`, `app-differential-diagnosis`, `app-differential-diagnosis-all-llms`

- **Where:** interview step AI panel (Part D), multi-LLM comparison, assessment confidence views. Read-only charting
  of the assistant's output with placement controls.
- **`app-diagnosis-item` (one row):** index bubble (compact lists), name (name or disease), "N LLMs" badge (tooltip =
  supporting model names) for multi-model results, verification badge, description/reasoning, Z-code "Specifics"
  (label + value, right aligned), metric columns **LIKELIHOOD** ("NN%", or a model range "min–max%" with tooltip "Range
  across models: min–max%", "—" when none) and **RISK** ("NN%" / "—"), placement arrows (move to Problem List / move to
  Differential / delete; locked state with reason tooltip), likelihood progress bar, finding chips (FOR = supporting,
  AGAINST = refuting). Confidence colour class by likelihood: ≤5 rare, ≤20 less likely, ≤50 possible, ≤70 probable,
  >70 most likely; likelihood tone ≥55 high / ≥25 mid / low; risk ≥35 elevated.
- **`app-differential-diagnosis` (panel):** sections: "Ungrouped - awaiting the assistant" (dashed indigo box; tooltip:
  "Moved into the Differential by you. On the next assessment the assistant evaluates it as a candidate: it may open
  a group for it, add it to an existing one, or add similar candidates beside it - it stays on the Differential either
  way."), then single list or **group cards** (accent = group colour) with header (group title, details tooltip, "N
  candidate(s)", owned badge "Added/Adjusted/Kept" with undo tooltip, keep ✓, edit ✎ "Rename / describe this group -
  the presenting problem it answers", remove 🗑 "Remove "{group}" - the assistant will not bring it back\nHolds back: a,
  b, c, +N more"), empty group "No candidates yet - the assistant fills this group from the dialog on the next
  assessment."; Problem list (confirmed problems; hidden on well visits); **To Be Decided** box (dashed amber, count);
  Z-codes section for well visits; empties "No differential diagnoses available" / "No preventive codes available".
- **Feature flags:** a build-time flag object currently **switches off** add group, edit group, keep group, PL→DD,
  TBD→DD and DD→PL placement moves, import from master list in the interview, and the "owned" badge (all `true` =
  hidden). The UI exists in code but is not offered.
- **`app-differential-diagnosis-all-llms`:** per-model column: model name header, DD list (grouped "DD Group Gn" cards
  when several groups), "Problem Lists" heading + items, empty " No diagnoses available from {model} ".
- **Kit mapping:** row → NEW **diagnosisCard** (title, code chip, verification badge, metric columns, meter bar, finding
  chips, actions); group card → `card` + `accordion`; findings → `multiple` chips (read-only).

---

## Link ICD-10s with Plan (AI order ↔ diagnosis linking)

- **Entry:** Link hover-menu (A&P toolbar / Plan sub-tab) → "Link unlinked orders" / "Link all orders"; lists-layout
  header buttons "Relink All" / "Link only unlinked orders" (group label "Link ICD-10s with Plan"); per-group relink in
  the plan form (Part C); the "Relink diagnoses to existing plan" option of the plan-overwrite prompt (Part D/shell).
- **Shown when:** the plan has at least one medication, lab, imaging, procedure, referral or vaccination order; hidden in
  the assessment-for-plan dialog.
- **Confirmations (relink only):** "Relink All?" — "This re-runs diagnosis matching across every order on the plan and
  REPLACES the existing links with the result. Links you set manually will be discarded, and an order the AI cannot
  justify will be left unlinked. Continue?" [**Relink All** / Cancel]; scoped: "Relink these orders?" — "This re-runs
  diagnosis matching for the N {lab orders, …} in this group only and REPLACES their links with the result. Links you
  set manually on them will be discarded, and an order the AI cannot justify will be left unlinked. Other orders are not
  touched. Continue?" [**Relink these orders** / Cancel]. "Link unlinked" runs without confirmation.
- **API:** `POST /soap-note/:id/prepare-diagnoses-to-orders { llmModel, relinkAll, orderTypes?, orderIds? }` → `{ plan }`;
  in addendum mode the same call with `previewOnly: true` and `soaSnapshot { assessment, plan }` returns `links` applied
  client-side (saved with the addendum).
- **Progress:** overlay "Relinking orders..." / "Linking unlinked orders..." (≈20 s, not cancellable).
- **After:** warning toast when orders remain unlinked: "N order(s) is/are not linked to a diagnosis. Link it/them from the
  order row, or add the diagnosis it belongs/they belong to."
- **Kit mapping:** menu → NEW **hoverMenuButton**; overlay → NEW **aiProgressOverlay**; confirm → `dialog`.

## Manage Linked Diagnoses — `app-diagnosis-management-dialog`

- **Entry:** an order row's "link diagnoses" action (lab, imaging, procedure, referral, medication, vaccination — Part C
  owns the row); assigned here because it is the diagnosis picker.
- **Purpose:** choose which assessment diagnoses justify one order, in priority order, plus an optional external
  diagnosis.
- **Layout:** header "Manage Linked Diagnoses" + close ×; table with columns **Order** (drag handle; disabled rows show a
  muted icon), **Active** (checkbox), **Type** (badge: "Problem List" for PAST, otherwise the type word), **Diagnosis
  Name** (name, " - {action label}", reasoning in small text), **ICD-10 Code**; footer row **EXTERNAL**: checkbox,
  "EXTERNAL" badge, name cell ("Click here to add external diagnosis" → inline *diagnosis autocomplete*), ICD-10 cell
  (click to edit: input maxlength 20, placeholder "Enter ICD-10 code"; "-" placeholder with title "Click to enter ICD-10
  code" / "Click to edit ICD-10 code"); empty "No diagnoses found"; footer **Cancel** / **Update Diagnoses** ("Updating..."
  + hourglass while loading).
- **Data:** the note's diagnoses (excluding To-Be-Decided and Ruled-out) with current links pre-ticked (matched by id or
  name+code), or `GET /plan/:orderId/diagnoses?orderType=lab|…`; external diagnosis from the order
  (`GET /lab-order/:id`, `/procedure-order/:id`, `/imaging-order/:id`, `/referral-order/:id`, `/medication/:id`,
  `/vaccination-order/:id`).
- **Rules:** drag only active rows; order defines priority (first = primary; the order is displayed under it in A&P).
  Unticking EXTERNAL clears its name/code. Returns `{ diagnoses[], externalDiagnosisName, externalDiagnosisICD10Code }`; the
  caller persists (`PATCH /plan/order-diagnoses { orders }`, Part C). The batch variant caps links at **4 per order**
  (labels Primary, Second, Third, Fourth; medications unlimited) — see Part C *order diagnosis batch dialog*.
- **Kit mapping:** `dialog` + `dataTable` (sortable rows with checkboxes) → NEW **orderedChecklist**; external row →
  `combobox` + `field`.

## Master ICD-10 list import / export from the assessment

- **Import** ("Add from master list" / "Import" buttons): opens the generic import dialog titled "Import from Master
  ICD-10 List" — "Select the problems you want to import to the Differential Diagnosis|Problem List." — listing the
  patient's master problems that are still open (no end date) and whose source is the target list (or no source);
  each shows problem name, ICD-10 Code, Action Plan, Source, Start Date, notes; duplicates (same name, case-insensitive,
  or same code) already on the note are flagged. Selected items are created with `POST /diagnosis` (type DIFFERENTIAL
  or PAST, status ACTIVE, verification and action copied, notes → reasoning, likelihood 100 for PL). Toasts: "Imported
  N diagnosis(es) to Differential Diagnosis. K already existed.", "Successfully imported N problem(s) to Problem List. K
  problem(s) were skipped (already exist).", "All selected problems already exist in …", errors "Assessment ID not
  found. Cannot import problems.", "Patient ID not found. Cannot import problems.", "Failed to import some
  diagnoses|problems. Please try again.". Data: `GET` master problem list by patient (page 1, 1000 rows).
- **Export** ("Export" buttons): dialog "Export Differential Diagnosis|Problem List to Master ICD-10 List" (960 px) with
  the export section component (Part A documents the export dialogs); PL exports all problems, DD exports only rows that
  have an action. Errors "Patient ID not found. Cannot export problems.", info "No items found to export.".
- **Enablement:** a global "show master logic" setting; import needs an assessment id and a patient id; export needs
  items. Disabled in the interview by the feature flag noted above.
- **Kit mapping:** `dialog` + checklist (`dataTable` with selection) — Part A's NEW **importExportDialog**.

## Favourite diagnoses (from the assessment)

- **Entry:** star on a diagnosis row (providers only) → favourites overlay anchored to the row; "Add from favorites"
  menus → type chooser → overlay with **Favorite Sets** tab. Overlay component and sets are Part C (*Plan —
  Favourites*); assessment-specific rules:
  - Overlay types: DD rows show DIFFERENTIAL + PAST favourites (saved as DIFFERENTIAL); PL rows the same (saved as PAST);
    Z codes only ZCODES.
  - "Add current item to favorites" requires a name ("Please fill in the diagnosis name before adding to favorites."),
    a catalog link ("Only diagnosis entries linked to the production catalog can be added to favorites.") and a
    billable code ("Only billable diagnosis entries linked to the production catalog can be added to favorites.");
    duplicate → "This item already exists in favorites"; failure "Failed to add favorite diagnosis".
  - Picking a favourite on a row replaces its name/code/catalog link; from the add menu it creates a new diagnosis.
  - Applying a **favourite set** creates its diagnoses (into DD/PL/Z) and its orders on the plan; errors "Assessment ID
    not found", "Plan ID not found"; set dialog toasts "Favorite set created successfully" / "Favorite set updated
    successfully".

---

## Assessment-for-plan dialog — `app-assessment-for-plan-dialog`

- **Entry:** from the interview/assessment step, "Generate plan" with the single-LLM path (shell/Part D decide when):
  the clinician must confirm the diagnoses' action plans before the AI writes the plan.
- **Layout:** full-height modal (94 vw, max 1200 px, 88 vh, not dismissible by backdrop): header "Select action plans for
  generating the plan" + explanation "The plan is generated from these diagnoses and their actions, plus any
  instructions you add. Both tabs edit the visit note directly — the same content as the Assessment and Plan
  Instructions tabs." + close ×; tab bar **Assessment** / **Plan Instructions** + **Edit All / View All** toggle (starts in
  View All); body = assessment form (lists layout, editable, order-linking hidden) or the plan-instructions transcriber
  (Part C/D); footer **Cancel** / **Generate Plan** (auto_awesome; disabled while validating).
- **Validation on Generate Plan** (also run when the dialog is skipped):
  1. No assessment or no diagnoses → error "No ICD-10 Codes Added" / "Please add an ICD-10 code to generate plan".
  2. Any To-Be-Decided item → "To Be Decided Items Not Resolved" — "N problem(s) are still marked To Be Decided and must
     be resolved before the plan can be generated.\n\n{names}\n\nIn the To Be Decided section, use Move To on each one to
     file it on the Problem List or the Differential, or delete it."
  3. Every diagnosis lacks an action → "No Action Plans selected for Diagnoses" — "Please select an action plan for a
     diagnosis or a patient problem to generate plan".
  4. Some lack an action → choice dialog "Unassigned Action Plans Found": "N diagnosis/problem/z code item(s) have no
     action plan selected. Do you want to remove these before generating the plan? - Continue Without Deleting: keeps
     them and still generates plan - Delete and Continue: removes unassigned items, then generates plan" — buttons
     **Continue Without Deleting** / **Delete and Continue** (red). Delete → `POST /diagnosis/delete-many`; failure "Delete
     Failed" — "Could not delete one or more diagnosis items. Please try again.".
- **Then (shell/Part D):** overwrite prompt "Overwrite Existing Content" (Regenerate / Don't regenerate / "Relink diagnoses
  to existing plan"), AI disclaimer, `POST /soap-note/:id/generate-plan` (stream) "Generating Plan...".
- **Kit mapping:** `dialog` (full screen) + `tabs` + embedded editors; validations → `dialog` (choice variant).

## ICD-10 validation dialog & assessment finalize gates — `app-icd10-validation-dialog`

- **Entry:** "Finalize Plan" and "Finalize SOAP Note / Order Note" (shell) run gates in order; the assessment-related ones:
  1. **Pending writes settle** (also commits any 10-s undo deletes): else "Changes are still saving" — "Cannot {finalize
     …} yet — some changes are still being saved. Please wait a moment and try again."
  2. **No To-Be-Decided items:** "To Be Decided Items Not Resolved" — "Cannot {action}. N problem(s) are still marked To
     Be Decided. … use Move To on each one … or delete it."
  3. Medication safety (Part C).
  4. **Billable & valid ICD-10 codes:** every DD/PL/Z (and legacy "Diagnoses") row: no code → *invalid*; code without a
     catalog link → *invalid*; linked codes are checked in bulk (`POST /diagnosis/check-billable-bulk [codes]` → `{ code:
     { isBillable } }`): missing → *invalid*, `false` → *not billable*. Any hit opens this dialog and stops finalising.
  5. (not order-only) **Unlinked orders:** dialog "Unlinked Orders" — "There are orders that are not linked to
     diagnosis.\n{Medications: - …}\nAre you sure you want to {Finalize Plan|Finalize}?" — **Confirm** / Cancel / **Link
     unlinked orders** (jumps to the plan).
  The SOAP finalize skips gates 3–5 when nothing in assessment+plan changed since "Finalize Plan" passed (signature of
  diagnoses, codes, actions, order links, safety statuses).
- **Dialog layout:** big red error icon, title "Non-Billable or Invalid ICD-10 Codes", subtitle "One or more diagnosis
  codes in the Assessment are not billable or invalid. Please select a valid billable ICD-10 code before finalising.",
  sections "Is Not Billable" (block icon, red) and "Invalid ICD-10 Code (result not found)" (warning, orange) — each item:
  name, code chip, section ("Diagnoses", "Differential Diagnoses", "Patient Problems", "Preventive and Administrative");
  button **Close**. 520 px, modal.
- **Next button:** in plan-edit and pre-consult-edit states the step's Next button is disabled while a billable check is
  loading (tooltip "Checking ICD-10 codes...").
- **UX notes:** the dialog only lists problems — no "fix" action; the user must close it, find the row and re-search.
- **Kit mapping:** `dialog` + grouped list → NEW **validationSummaryDialog** (grouped issues with jump-to links).

---

## E/M coding — "CPT" tab of the preview panel (sick visit) — `app-cpt-code-selector-sick` (+ `app-cpt-header`)

- **Route / entry:** the note's right-hand preview panel shows a **CPT** tab next to "Preview" when the state is plan
  edit (`SOAPNOTE_CONSULT_EDIT_SOAP` / `SOAPNOTE_CONSULT_PLAN_FINALIZED`), the note is not order-only, and the visit is
  a sick visit (well visits get the *well* selector). Editable when in addendum mode, or `canManualEdit &&
  canGeneratePlan`; otherwise read-only.
- **Purpose:** choose the office-visit E/M code (99202–99215, 99242–99245) by medical-decision-making complexity or
  by time, with an AI recommendation.
- **Layout:**
  1. **Header** (`app-cpt-header`, sticky, split): left blue panel — patient-type tag ("New Patient" / "Established" /
     "Referred" / "Unknown"), the current CPT code in very large type (or "—"), caption "Current CPT Code" (time-based
     styling when method = TIME); right amber panel — "Linked Diagnoses" + count badge + code chips (codes of diagnoses
     with a billable action).
  2. **Method tabs:** **Complexity-Based** ("AI-powered clinical analysis", psychology icon) / **Time-Based** ("Duration
     with patient", schedule icon) with active indicator.
  3. **Complexity panel:** "Select Complexity" select — **Use AI Recommendation** (empty value), Straightforward, Low
     Complexity, Moderate Complexity, High Complexity; **AI Recommendation** card: "Referral Complexity Bonus" chip (when
     patient type = Referred), buttons **Recompute with Single LLM** (when a suggestion exists) / **Compute with Single
     LLM** (when none) and **Compute with Multi LLM**; fallback "No AI recommendation yet. Click the button to compute a
     recommendation based on the current Visit note."; recommended code + complexity + description; **Clinical
     Reasoning** (rich text); **CPT Upcoding Suggestions** (rich text).
  4. **Time panel:** "Time with Patient (minutes)" number input + "min"; **Time Thresholds** list ("15-29 min → 99202" …);
     **Selected Code** card (code, time band, description, "Based on N minutes with patient") or error **Time Outside Valid
     Range** — "Valid range: 15+ minutes" (new) / "20+ minutes" (referred) / "10+ minutes" (established).
  5. States: progress bar "Generating CPT Codes" (≈8 s); error card with title "Failed to Load CPT Codes" / "Failed to
     Generate AI Recommendation" / "Operation Failed", message, **Cancel** and **Retry Loading / Retry Recomputation /
     Retry** (the retry handler only logs — no effect); empty "No Visit Note Data — Visit Note ID: …".
- **Code tables** (front-end constants; "value" = displayed reference amount):
  | Patient type | Straightforward | Low | Moderate | High |
  |---|---|---|---|---|
  | New | 99202 ($109, 1-2 elements) | 99203 ($166, 3-4) | 99204 ($234, 5-6) | 99205 ($311, 7-8) |
  | Established | 99212 ($76) | 99213 ($118) | 99214 ($167) | 99215 ($211) |
  | Referred (consult) | 99242 ($125) | 99243 ($180) | 99244 ($275) | 99245 ($390) |
  | Patient type | Time bands |
  |---|---|
  | New | 15-29 → 99202, 30-44 → 99203, 45-59 → 99204, 60-74 → 99205 (above → highest) |
  | Established | <10 → 99211, 10-19 → 99212, 20-29 → 99213, 30-39 → 99214, 40-54 → 99215 |
  | Referred | 20-29 → 99242, 30-39 → 99243, 40-59 → 99244, 60-74 → 99245 |
- **Rules:**
  - Defaults: patient type from the note (else Established); coding method from the note (else Complexity); time =
    saved consultation duration, else pre-consult + consult interview durations (ms → minutes), else 30.
  - On open, if no code is saved and editable → AI complexity: `POST /soap-note/:id/generate-complexity { llmModel,
    recompute }` → `{ complexityLevel, complexityReasoning, cptSuggestion }`. Requires S, O or A data ("Insufficient Visit
    note data. Please ensure the Visit note has assessment, objective, or subjective data before generating AI
    recommendations."); error "Failed to generate AI recommendation. Please try again."
  - First AI result applies **"higher of time vs MDM"**: if the time-based code ranks above the complexity code the
    method switches to Time.
  - Any change (method, override, time [3 s debounce]) → `POST /soap-note/:id/save-cpt-data { complexityLevel,
    complexityReasoning, cptSuggestion, cptCode: { code }, consultationDuration, cptCodingMethod }`; error "Failed to
    save CPT data". Read-only → info toast "CPT code generation is disabled. Plan generation or manual editing is not
    allowed."
- **UX notes:** two different, hard-coded E/M fee tables exist in the product (this selector vs. the CPT Codes panel
  below) with different amounts and time bands; retry button does nothing; reasoning is HTML.
- **Kit mapping:** header → NEW **codeHeroHeader** (big code + linked chips); method tabs → `tabs` (cards); complexity →
  `choice` select; time → `field` (number) + thresholds `facts`; AI card → NEW **aiRecommendationCard**.

### Multi-LLM complexity dialog — `app-multi-llm-dialog`

- **Entry:** "Compute with Multi LLM". 90 vw modal "Multi LLM Complexity Analysis" (psychology icon) + close.
- **Loading:** AI progress overlay "Running Multi LLM Analysis..." (estimate **6 min**, cancellable) and four model
  status cards (pending → running → completed / error).
- **Results:** tabs **Combined Analysis** (options: complexity level coloured by level, "N vote(s)", "(model list)",
  selected ✓ / primary ★, "Clinical Reasoning:", "CPT Suggestions:"; primary pre-selected) and **Individual Results**
  (per model: name, complexity, reasoning, suggestions). Error card "Analysis Failed" + "Failed to generate Multi LLM
  analysis. Please try again." + **Retry Analysis**. Footer **Recompute** / **Apply Selected Result**.
- **API:** `POST /soap-note/:id/generate-multi-llm-complexity {}` (optionally streamed) → `{ combinedResults[] {
  complexityLevel, voteCount, votingLLMs[], isPrimary, combinedReasoning, combinedCptSuggestion }, individualResults[] {
  llmName, complexityLevel, reasoning, cptSuggestion } }`. Apply → sets complexity, reasoning, suggestion, recomputes
  the code (higher of time vs MDM) and saves.
- Kit: `dialog` + `tabs` + selectable `card`s → NEW **consensusResultPicker**.

## E/M coding — "CPT" tab (well visit) — `app-cpt-code-selector-well`

- **Entry:** same CPT tab when the visit is a well (preventive) visit.
- **Layout:** `app-cpt-header` (with "Patient Age — N years" and "CPT Age Range" boxes); card "Well Visit CPT Code Rules" —
  "Age-based selection criteria for preventive medicine services"; tabs **New Patient (7)** / **Established Patient (7)**;
  panels "New Patient Services — Initial comprehensive preventive medicine visits" / "Established Patient Services —
  Periodic comprehensive preventive medicine visits"; rule tiles (code, ✓ on the current rule, description, cake icon +
  age range); **Close** when shown as a dialog.
- **Code table:** New 99381 (<1 y, $45), 99382 (1–4, $55), 99383 (5–11, $65), 99384 (12–17, $75), 99385 (18–39, $85), 99386
  (40–64, $95), 99387 (65+, $105); Established 99391 (<1, $35), 99392 ($45), 99393 ($55), 99394 ($65), 99395 ($75), 99396
  ($85), 99397 (65+, $95).
- **Rules:** on open it computes the code from patient type + age (from date of birth) and **saves immediately** —
  `POST /soap-note/:id/save-cpt-data { cptCode: { code, name, description, type: "EM", value, units: 1, selected: true },
  complexityReasoning: "Well visit CPT code selected for <patient> based on patient age (N) and type (T)",
  consultationDuration: 0, cptCodingMethod: "PREVENTIVE" }` — even when the tab is read-only (no guard in code). Toast when
  the server reports `priceUpdated`: "CPT code saved successfully. Service price updated for insurance payment." Errors
  "Unable to determine appropriate CPT code for the given age and patient type", "Missing CPT code or Visit note ID",
  "Failed to save CPT code to the server".
- **UX notes:** silent write on view; reasoning embeds the patient's name; no manual override.
- **Kit mapping:** `tabs` + rule `card` grid; header as above.

## CPT Codes panel — `app-cpt-panel` (+ `app-code-card`, `app-complexity-reason-dialog`)

- **Entry:** appointment row action "CPT codes" (scheduling module) → opens the panel for that appointment's visit note
  (error "No Visit note found for this appointment"); mounted globally and inside the visit-note page with its floating
  launcher ("CPT Codes" / "Hide CPT Codes", bottom-right) hidden there.
- **Layout:** blurred backdrop + centred modal (880 px, 75–86 vh): blue header "CPT Codes" + close; **Selected Codes**
  card (buttons **Save Codes**, **Save and Generate Claim** [needs an appointment]; "ICD-10 Codes:" chips; selected code
  cards in minimal form — click removes); tabs **Evaluation/Management** and a lab/procedure tab:
  - E/M tab: "Suggestion Panel" form — **Patient Type** toggle (New / Established / Referred; disabled = display only),
    **Complexity based Suggestion** select (Straightforward, Low Complexity, Moderate Complexity, High Complexity) with an
    info icon that opens an external E/M MDM reference chart (PDF, new tab), **Visit-Time based Suggestion (minutes)**
    (number 5–120 step 5, default 30); warning "Selected complexity differs from suggested"; reasoning chip ("Add reasoning
    details" or the reasoning text, underlined when long) → complexity reason dialog; "Selection Panel": **Time-based
    Codes** and **Complexity-based Codes** as code cards (click toggles selection; suggested cards pulse).
  - Lab/procedure tab: code cards from AI generation; empty "No lab or procedure codes found. Generate codes first."
- **Code card (`app-code-card`):** code number, badge (time / complexity / source model), units input (1–99, selected lab
  codes only), "$charges", description (2-line clamp), "ICD-10:" chips (lab: its own codes; E/M: the visit's codes);
  classes selected / suggested (pulse) / minimal.
- **Rules (CPT service):** E/M suggestions computed client-side from patient type + complexity + time; if no E/M code is
  selected the higher-priced of the time and complexity suggestions is auto-selected (tie → complexity); only **one E/M
  code** can be selected (selecting another replaces it); E/M range 99201–99499 detected by number; read-only when the
  visit's payment status is `PAYMENT_CLEARED`. Fee table (front-end): new 99202 $69.87, 99203 $109.01, 99204 $163.35,
  99205 $215.75; established 99211 $45, 99212 $55, 99213 $85, 99214 $125, 99215 $165; consultation 99242 $75, 99243 $115,
  99244 $175, 99245 $225 (time suggestion for new ≤15 min yields 99201, which has no fee — legacy).
- **Save:** if the suggested complexity code is not the selected one → **Complexity-Based Code Selection** dialog: "You
  didn't select the suggested complexity-based code: **CODE**" / "Please provide your reasoning:" textarea (placeholder
  "Enter your clinical reasoning", 4 rows) / **Cancel** / **Save** (disabled when empty). No codes → error toast "No codes
  selected". `POST /soap-note/:id/cpt-codes/save { selectedCodes: [{ code, reason, complexity, basedOn, source, charges,
  linkedIcd10Codes, type, units }], consultationDuration, complexityLevel }` → toast "CPT codes saved successfully".
- **Other API:** `GET /soap-note/:id/cpt-codes` (→ paymentStatus, linkedIcd10Codes, cptCodes.selectedCodesDetails,
  patientType, complexityLevel, consultationDuration); auto-generate on open `POST /soap-note/:id/cpt-codes/generate {
  model }` (only lab codes from the response are used); claim: `POST /appointments/:id/generate-claim {}` ("Claim generated
  successfully" / "Failed to generate claim" / "Appointment ID is required to generate claim") — "Save and Generate Claim"
  instead opens the claim-generation dialog (billing module).
- **Kit mapping:** modal → `dialog`; code cards → `card` (selectable) → NEW **selectableCodeCard**; form → `field`,
  `choice`; reasoning dialog → `dialog` + `field`.

---

## Investigate tab — `investigative-flowchart` (+ `flow-chart-preview`, `app-mermaid-text-dialog`)

- **Route / entry:** form tab **Investigate** (consult states outside the pre-consult/SOA steps).
- **Purpose:** AI-drawn diagnostic work-up flowchart for the current note.
- **Layout:** full-height canvas (viewport − 128 px) rendering a flowchart diagram with pan/zoom controls (zoom 0.5×–10×,
  fit + centre); two floating action buttons (hidden in read-only): **Show Mermaid Text** (text_snippet) and **Recreate
  Flowchart** (refresh; hourglass while loading); loading overlay with a percentage counter (eases towards 50 % over
  ~50 s), spinner, "Regenerating flowchart...", **Cancel**.
- **States:** placeholder graph "Drawing Investigative Flow" while empty; fallback graph "Data not sufficient" when the
  text cannot be rendered; errors "No diagram data", "Mermaid parse error: …", "Failed to render diagram". Non-ASCII
  characters are stripped before parsing. Node click is only logged (no drill-down).
- **API:** on open (not read-only) `POST /soap-note/investigative-flowchart { soapNoteId }` → `{ flowchart }` (cached per
  note in the service; re-opening does not refetch); Recreate → same with `recreate: true`; Cancel unsubscribes.
  `POST /soap-note/evidence-flowchart { soapNoteId }` exists in the service but has no UI caller.
- **Mermaid text dialog:** title (code icon) "Flowchart Code", monospace read-only text, **Copy** (clipboard) / **Close**;
  empty "No flowchart data available".
- **UX notes:** generation can take minutes; no explanation of nodes; diagram text editing impossible.
- **Kit mapping:** NEW **diagramViewer** (render text diagram, pan/zoom, regenerate, view source); copy dialog → `dialog`.

## Assessment in the preview panel — `assessment-preview`, `diagnosis-reasoning-block`

- **Purpose:** read-only document view of the assessment (also basis of the PDF).
- **Content:** "Problem List (Known)" (list items: name, citation numbers, "Status:", "Action:", "Specifics:", "Icd10 Code
  Reference:" links), "Preventive / Administrative", "Differential Diagnoses" (grouped: "DD Group Gn" or "DD Group Gn ·
  name" + italic group details); "None" when empty. Clicking a heading or item focuses that field in the form (scroll +
  blink). Each item's reasoning shows in a collapsible **Reasoning** block with badge "For provider reference only"
  (expanded by default, spelling highlights). Citation sources list at the end (Part D).
- **Combined A&P document rules:** ruled-out diagnoses are left out; per diagnosis: name, ICD-10, verification label and
  its linked orders grouped "LAB:", "IMAGING:", "PROCEDURE:", "REFERRAL TO:", "VACCINATION:", medications (with DAW/SP,
  dose, dispense, supply, refills); orders without a diagnosis listed separately; only diagnoses with a billable action
  get citation numbers.
- Kit: `facts` / document view — NEW **clinicalDocumentPreview** (parent owns).

## Read-only ICD chips — `app-icd-chips`

- Chip set of ICD-10 code strings (light-blue chips). Declared in the patient module; **not used by the visit-note
  editor** (no template references it). Kit: `multiple` (read-only chips).

## Terminology code-link dialog — `app-code-candidate-dialog`

- **Not a diagnosis feature:** opened by "candidate-select" fields of the generic array form (orderable/resultable setup:
  **LOINC** and **UCUM** codes). Header "{field title} — {item name}"; section "Suggested" (candidate code + name options,
  plus **No code**), **More: search all codes** → "All codes" server search (`/clinical-terminology/loinc` or `/ucum`,
  placeholder e.g. "Search LOINC code or test" / "Search units") with **Back to suggestions**; footer "Linking: CODE ·
  name" + **Cancel** / **Link**. Kit: `dialog` + `choice` + `combobox` → NEW **codeLinkDialog**.

## Diagnosis search keywords (settings) — `app-diagnosis-search-keyword`(-edit-dialog)

- Settings tab (permission `SETTINGS_TAB_DIAGNOSIS_KEYWORDS`; create/update/delete via `DIAGNOSISSEARCHKEYWORD_*`):
  table "Diagnosis Search Keyword" — columns Keyword, ICD-10 Code, Diagnosis Names, Actions; search "Search by diagnosis
  keyword"; "New Diagnosis Keyword"; per keyword: rename, add diagnosis ("Add Diagnosis" via ICD-10 search), delete
  diagnosis, drag to reorder mapped codes, delete keyword; toasts "Diagnosis successfully added", "Diagnosis
  successfully deleted", "Diagnosis keyword deleted". API `GET/POST /diagnosis-search-keyword`, `PATCH/DELETE
  /diagnosis-search-keyword/:id { keyword, icd10SerialNos }`. Purpose: curated keyword → ordered ICD-10 list that steers
  diagnosis search results (settings agent owns the screen).

---

## API summary (assessment & CDS)

| Method | Path | Used by | Payload / notes |
|---|---|---|---|
| GET | `/diagnosis/search?query=&zCodesOnly=` | search dialog, autocomplete | ≥2 chars |
| GET | `/diagnosis/searchv2?query=&limit=&offset=` | clinical selection "Show More" | paging |
| POST | `/diagnosis` | add / import / favourite | name, icd10Code, supportingEvidence, orderNo, assessmentId, type, likelihood, risk, groupNumber, priority, action, status, diagnosisVerificationStatus, isBillable, globalDiagnosisCatalogId (+isDiagnosis) |
| PATCH | `/diagnosis/:id` | row edits, moves, verification | any of the above; moves `{type, groupNumber, orderNo, diagnosisVerificationStatus}`; verification `{name, icd10Code, verificationConfidencePercent?, generationMethodUpdateSource:"VERIFICATION"}` |
| DELETE | `/diagnosis/:id` | row delete | — |
| POST | `/diagnosis/delete-many` | group delete, "Delete and Continue" | `{ ids }` → `{ deleted, failed[{message}] }` |
| PATCH | `/diagnosis/order` | Auto Arrange | ordered id list |
| PATCH | `/diagnosis/assessment/:assessmentId/groups/:groupId` | group edit | `{ name, details }` |
| GET | `/diagnosis/check-billable/:code` | row blur | → `{ isBillable }` |
| POST | `/diagnosis/check-billable-bulk` | finalize gate | `[codes]` → `{ code: { isBillable } }` |
| PATCH | `/assessment/:id` | assessment text fields | `{ comments \| overallHealthSummary \| wellVisitSummary \| patientConsultSummary }` |
| POST | `/soap-note/:id/search-clinical-items` | Verify Diagnoses & Codes | `{ entityType:"diagnosis", items, useLLM, llmModel, searchMode }` (read-only search; allowed by the guard) |
| POST | `/diagnosis-verification/verify` | auto verification | `{ diagnoses[{id,name,icd10Code}], soapNoteId, recheckAll }` |
| GET | `/diagnosis-verification/billable-alternatives/:code` | billable options | → `{ options[{icd10Code,name}], total }` |
| GET/DELETE | `/diagnosis-verification/cache` | admin (no UI here) | cache size / clear |
| POST | `/soap-note/:id/prepare-diagnoses-to-orders` | Link ICD-10s with Plan | `{ llmModel, relinkAll, orderTypes?, orderIds?, previewOnly?, soaSnapshot? }` |
| GET | `/plan/:orderId/diagnoses?orderType=` | Manage Linked Diagnoses | — |
| PATCH | `/plan/order-diagnoses` | save links (Part C) | `{ orders }` |
| POST | `/soap-note/:id/generate-complexity` | sick CPT AI | `{ llmModel, recompute }` |
| POST (SSE) | `/soap-note/:id/generate-multi-llm-complexity` | multi-LLM complexity | `{}` |
| POST | `/soap-note/:id/save-cpt-data` | CPT tab | `{ complexityLevel, complexityReasoning, cptSuggestion, cptCode, consultationDuration, cptCodingMethod }` |
| GET / POST | `/soap-note/:id/cpt-codes`, `/cpt-codes/generate`, `/cpt-codes/save` | CPT Codes panel | see panel |
| POST | `/appointments/:id/generate-claim` | CPT Codes panel | `{}` |
| POST | `/soap-note/investigative-flowchart` | Investigate tab | `{ soapNoteId, recreate? }` → `{ flowchart }` |
| POST | `/soap-note/evidence-flowchart` | (no UI) | `{ soapNoteId }` |
| GET/POST/PATCH/DELETE | `/diagnosis-search-keyword[/:id]` | settings | `{ keyword, icd10SerialNos }` |
| GET | `/soap-note/:id/placement-decisions`, POST same, POST `/:decisionId/revert` | assistant placement decisions (Part D) | — |

---

## Part C — Plan (orders, favourites, medications & e-prescribing, plan text, screenings) — part overview

> Part C of the `soap-editor` group. CODE-ONLY analysis of the minified bundle (no browser was used for this part), so every fact below is *(from code)* unless marked otherwise. Chunk references: `OCRRVPYL` (plan form, favourites, plan services), `3WZ3KC6U` (shared dialogs, autocompletes, plan/medication/e-Rx client services), `NPXJ4QQN` (generic record-form engine, RxTerms dialog, previews), `JRGTFZT6` (orders confirmation), `DORCGNDD` (e-prescription dialog), `CPBM4SUY` (medication option lists + frequency maths), `JMAIYEGH`/`Y7C75SXH` (order status), `G5I76LJF` (favourite services), `V24REE6C` (lab-order CRUD), `KGFHC64U` (screening service), `XCOYHEMC`/`N2KVS4SF` (AI regeneration + SoapNote service).
>
> Vendor names that appear as on-screen labels (the external e-prescribing vendor, the national reference-lab vendor whose names/codes are shown) are kept only where they are literal UI text; the reference app's own brand is never written.

## Where the Plan lives in the editor

- **Tab:** the editor's `Assessment & Plan` tab (see `soap-editor` shell part / Part B) hosts `app-assessment-plan-form-interface`. That container shows a sub-tab strip (`Assessment` / `Plan` / `A&P`) built from `["Assessment","Plan","Assessment & Plan"]` *(from code)*:
  - **A&P (combined, default)** → the assessment list is drawn "grouped" and the Plan component is projected *inside each diagnosis* with `groupByDiagnosis = true` (orders appear under the diagnosis they are linked to, plus an **Unlinked Orders** group). See [Plan — grouped by diagnosis](#plan--grouped-by-diagnosis-ap-combined-view).
  - **Plan** sub-tab → the Plan component in its **flat layout** (all plan sections stacked with a section nav). See [Plan — flat layout](#plan--flat-layout-plan-sub-tab).
  - **Order-only notes** (`soapNoteType = ORDER_ONLY`) show only `Plan` (no Assessment); in the plan-edit state the whole editor's tab list collapses to `["Plan"]` *(from code, state helper)*.
  - Sub-tabs are filtered by the AI-draft manager (`draftManager.filterTabs`): a sub-tab that is part of an AI draft shows a small **Draft** pill; while bulk-delete mode is active the sub-tabs are disabled.
- **Sticky chrome above the Plan sub-tab** (`ap-sticky-chrome`): sub-tab buttons; when on `Plan` and editable: an `app-ap-hover-menu` **Link ICD-10s with Plan** menu (`Link unlinked orders` [add_link] / `Link all orders` [autorenew]; disabled while linking or in bulk delete; hidden for order-only notes) and a **Bulk delete** button (hidden while reviewing an AI draft) which turns into **Cancel** / **Delete (n)** while active; and, when the plan has ≥1 medication and is editable, the **medication safety widget** (see [Medication safety widget](#medication-safety-widget-app-medication-safety-widget)).
- **Other states:** in `SOAPNOTE_CONSULT_EDIT_SOA` the editor shows a separate `Plan Instructions` tab (dictation, see [Plan instructions transcriber](#plan-instructions-transcriber-app-plan-instructions-transcriber)); in plan-edit/finalized states the A&P tab opens on `Assessment & Plan`.

## Plan — flat layout (Plan sub-tab)

- **Route / entry:** `/dashboard/visit-note` → `Assessment & Plan` tab → `Plan` sub-tab (component `app-plan-form-interface`, `groupByDiagnosis = false`).
- **Roles:** see inventory; all inputs disabled when `readOnlyMode`.
- **Purpose:** one scrolling form with every plan section of the note.
- **Layout (top → bottom):**
  1. `app-soap-section-nav` — chip nav of sections; each chip shows whether the section has data and hides sections whose config is missing. Order and labels *(from code)*: **Immediate Actions · Medications · Labs · Imaging · Procedures · Referrals · Vaccinations · Education · Follow Up · Comments**. Clicking a chip scrolls the **preview** document to that field (`scrollToPreviewField {section:'plan', fieldKey}`) and focus-blinks the section.
  2. **Immediate Actions** card (icon `flash_on`) — textarea + AI-draft keep/clear toggle (`app-draft-field-toggle`, field key `plan.immediateActions`).
  3. **Prescribed Medications** order section (see [Medications](#plan--prescribed-medications-section)).
  4. **Labs** · 5. **Imaging Orders** · 6. **Procedure Orders** · 7. **Referral Orders** (with a ZIP/radius lead row) · 8. **Recommended Vaccinations** — each an order section card list (see below). Each list sits on a "bulk-delete surface" when it has items.
  9. **Patient Education** card (icon `school`) — textarea + draft toggle (`plan.education`).
  10. **Follow Up** card (icon `schedule`) — textarea + draft toggle (`plan.followUp`).
  11. **Additional Comments** card (icon `comment`) — textarea (`plan.comments`), no draft toggle.
  12. `app-spelling-suggestions-popover` (spell-check suggestions for any plan textarea or order text; applying one rewrites the field or the order cell).
  - Note: the array order in the config is Labs, Imaging, Procedures, Referrals, Medications, Vaccinations, but the template draws Medications first *(from code)*.
- **Fields (plan text):**

| Label | Control | Required | Validation | Default | Notes |
|---|---|---|---|---|---|
| Immediate Actions | textarea | no | none | empty / AI-generated | display name "Immediate Actions" |
| Patient Education | textarea | no | none | AI-generated | stored as `plan.education` |
| Follow Up | textarea | no | none | AI-generated | `plan.followUp` |
| Additional Comments | textarea | no | none | — | stored as `plan.comments` ("Plan Comments" in history) |
| *(hidden)* Patient Disposition | — | — | — | — | `patientDisposition` is handled by the same save code but has no input in this template |

- **Autosave:** typing updates the in-memory note and schedules a save **3 s** after the last keystroke per field; blur saves immediately. Save = `PATCH /plan/:planId` with only the changed key (`{immediateActions}` / `{education}` / `{followUp}` / `{comments}` / `{patientDisposition}`), then a `fieldChanged` event refreshes the preview. Failures are logged only (no toast); a generic retry/revert hook (`retryOnSave` / `revertOnSave`) exists for the shell's pending-writes manager. In addendum mode writes are blocked by the shell (`addendumModeService.notifyBlockedSave`).
- **States:** read-only → textareas disabled, header buttons with `allowInReadonly` (PDF viewers, Export) remain; AI draft review → each draftable field shows **Will be kept / Will be cleared** toggles (tooltip "Keeping this. Untick to clear it when you finish." / "Will be cleared when you finish the AI draft. Tick to keep it.").
- **API:** `PATCH /plan/:planId` (text fields). Catalog reads on init: `GET /imaging-type?page=1&per_page=1000`, `GET /vaccination-type?…per_page=1000` (with `cvxCodes`), `GET /provider-taxonomy?…per_page=1000`.
- **UX notes:** four separate free-text cards plus six order lists on one long page; the section nav helps but there is no "collapse all"; medications are drawn first although the nav lists them second; Additional Comments has no draft toggle while its siblings do (inconsistent).
- **Kit mapping:** section nav → `tabs` (pill/anchor variant, counts) or **NEW: `sectionNav`** (anchor chips with has-data dots that scroll a document); text cards → `field` (long text) inside `card`; draft toggle → **NEW: `draftKeepToggle`**.

## Plan — grouped by diagnosis (A&P combined view)

- **Route / entry:** A&P tab → `A&P` sub-tab (default). The Plan component is rendered inside `app-assessment-form-interface` (layout `grouped`) with `groupByDiagnosis = true`.
- **Purpose:** problem-oriented plan — every diagnosis card of the assessment shows the orders linked to it.
- **Layout:**
  - Per diagnosis group (one per diagnosis in assessment buckets *Current*, *Differential*, *Problem List (Past)*, *Z-codes*): six mini order lists (Medications, Labs, Imaging, Procedures, Referrals, Vaccinations), each filtered with `rowFilter = item ⇒ resolveGroupId(item) === group.id`. A list is hidden when it has no rows for that group. An empty group shows the hint **"Nothing ordered for this diagnosis yet — use *Add order* above to add one, and it will be linked here automatically."** (icon `playlist_add`).
  - The add control per diagnosis is the diagnosis card's **Add order** hover menu (items = one per order type, labelled with the type's add-button text: *Add Lab Order, Add Imaging Order, Add Procedure Order, Add Referral Order, Add Medication, Add Vaccination*). Adding from a group arms "pending group add": the new row is stamped with `diagnoses = [{diagnosisId, name, icd10Code, orderNo: 1}]` (the group's diagnosis becomes the order's primary diagnosis) and, once created, `PATCH /<order-type>/:id {diagnoses}` links it (error: "The order was saved but could not be linked to the diagnosis.").
  - **Unlinked Orders** group at the end (icon `link_off`, collapsible chevron with tooltip Expand/Collapse): orders whose first linked diagnosis is missing/not in the assessment. Header has the add-order hover menu and a ⋮ menu with **Link unlinked orders with AI** (`add_link`, disabled while linking). When empty it shows **"All set — every order is linked to a diagnosis."** (icon `task_alt`).
- **Rules (from code):**
  - *Group placement:* "The first linked diagnosis decides where an order appears — in this view and in the SOAP note PDF." Changing an order's links so that it moves group asks **Move this order? / Move these orders?** — `"<order>" will move from "<diagnosis (ICD)>" to "<diagnosis (ICD)>"` lines + that sentence; buttons **Move** / **Cancel**.
  - Per-group header buttons: **Relink these orders** (re-runs AI matching for the orders under this diagnosis only) instead of *Relink All*; *Link only unlinked orders* is shown only on the Unlinked group. Group actions that need saved rows warn **"Save this group's orders first, then run the action again."**
  - In grouped mode individual row delete is hidden unless "edit all cards" mode is on; bulk delete applies to the Unlinked group lists only; drag-reordering is off (`isOrderable: false`) and every mini list shows its item count.
  - The plan's free-text cards (Immediate Actions, Patient Education, Follow Up, Additional Comments) are **not** rendered in this view — only on the `Plan` sub-tab.
- **Kit mapping:** diagnosis group → `card` + nested order lists; Unlinked group → `accordion`; move confirmation → `dialog` (confirm). **NEW: `problemOrientedPlan`** — a list of problems each owning typed child item lists, with drag/re-link between problems and an "unassigned" bucket.

## Order section cards (shared behaviour of every plan list)

Every plan list is an instance of the config-driven record-form engine (`app-generic-record-form`, Part A documents the engine). Plan-specific config and behaviour *(from code)*:

- **Card layout:** each order is a card in a 12-column grid; the card title is the main field (`cardTitleKey`), a code chip (`cardCodeKey`), subtitle keys, an ellipsis (details/notes) and inline keys; the full field grid opens when the card is edited ("edit all cards" toggle exists at editor level). Items can be **reordered by drag** (`PATCH /<type>/order` with new `orderNo`s) and **dragged onto a delete drop-zone** (undo-able delete toast; see bulk delete below).
- **Header:** title with icon + item count, then `customHeaderButtons` (coloured pills; some `showInHeader`, the rest in an overflow ⋮ menu, which also holds **Link Diagnoses (All)** (`healing`) whenever the list has rows and `showDiagnosis`), a ★ **favourites** button (if `showFavorite` and no favourites entry in the add menu), and the **Add …** button which opens the add menu. Common add menu = **Add from search** (or **Add**) + **Add from favorites** (the favourites entry is removed when ★ is not allowed). "Add" on a list whose main field is a lookup (labs, procedures, medications) opens the lookup immediately and only creates the row after a pick (deferred add); for imaging/referrals/vaccinations it adds an empty card.
- **Per-row actions:** ★ favourite toggle (opens the favourites overlay anchored at the row), 🔗 **link diagnoses** (filled when linked, outline when unlinked; tooltip lists "• Name (ICD)" lines; disabled for inactive rows), custom actions (e.g. medication sync icon), delete (✕) — hidden in grouped view unless edit-all.
- **Section-level "Link ICD-10s with Plan" group** (in every order list's header overflow, hidden for order-only notes): **Relink All** (tooltip "Re-run diagnosis matching across every order in THIS section and replace its links with the result. An order the AI cannot justify is left unlinked.") and **Link only unlinked orders** ("Run diagnosis matching only for orders in THIS section that carry no diagnosis yet. Links that already exist are left untouched."). Both disabled while a linking job runs. See [AI order ↔ diagnosis linking](#ai-order--diagnosis-linking).
- **Bulk delete:** "Bulk delete" mode (from the A&P chrome) puts selection checkboxes on rows; **Delete (n)** confirms; deletes call `DELETE /<type>/:id` (or `POST /<type>/delete-many {ids}`); drag-to-delete uses an undo toast before committing; failure toast `Error deleting <arrayKey>` (or the API message).
- **AI draft mode:** when the plan holds an AI draft, rows show keep/clear checkboxes; checking a **controlled** medication asks **Controlled medication** — "This is a controlled medication. Are you sure you want to include it in the plan?" [Include]; several → **Controlled medications in selection** — "This selection includes N controlled medications. Controlled substances require extra caution. Are you sure you want to include them in the plan?" [Include all].
- **Save model:** a new row is created (`POST /<type>`) once its required field is filled (for lookup columns the dialog completes a *deferred add*); later edits `PATCH /<type>/:id` per changed cell (blur); `blockSaveCondition` messages are toasted (medications: only on "Done"). In addendum mode new rows get temporary ids `addendum-temp-…` and writes are held by the addendum service.
- **Read-only:** `isItemReadonly` / `isItemInactive` per row (medications synced from e-Rx are read-only; archived e-Rx meds are greyed `#f3f4f6`).
- **Kit mapping:** **NEW: `recordCardList`** — typed, config-driven card list with header actions, add menu, inline grid edit, row actions, drag reorder, drag-to-delete with undo, bulk select, draft keep/clear, linked-catalog indicator, status pill column.

### Labs section (`labOrders`)

- **Config:** title **Labs** (icon `science`), add button **Add Lab Order**, item count shown, `showDiagnosis`, `showFavorite`, bulk delete, add menu **Add from search / Add from favorites**. Merge keys from API: `orderable`, `orderableValue`, `globalLabTestCatalog`. Empty text **"No lab orders added"**.
- **Header buttons:** **Ready All Lab Orders** (green, `check_circle`, shown when ≥1 row; opens the [Orders confirmation dialog](#orders-confirmation-dialog-app-orders-confirmation-dialog)); **Orders** (blue, `visibility`, tooltip "View Lab Orders PDF (generates if not yet created)", allowed in read-only); the two *Link ICD-10s with Plan* items. A **Verify Lab Orders & Codes** action exists in code (`VERIFY_PLAN_LAB_ORDERS`) but is not in the header list.
- **Fields:**

| Label | Control | Req | Validation / rules | Notes |
|---|---|---|---|---|
| Name | lookup-dialog (placeholder "Click to search and select") | ✓ (main field) | must be picked from the catalog search or a custom entry | opens *Add/Edit Lab Order* search; shows a "linked to catalog" indicator + linked details (reference-lab display name / code) when `globalLabTestCatalogId` is set |
| Lab Test Code | lookup-dialog | — | same dialog | LOINC (`labTestCode`) |
| Status | status-badge (read-only pill) | — | — | `orderableValue.status`: *Not Ready Yet* (muted, `do_not_disturb_on`) → *Awaiting* (`schedule`) → *Sample collected* (amber, `science`) → *Report uploaded* (sky, `upload_file`) → *Result received* (green, `check_circle`); extra amber pill **Pending approval** (`hourglass_top`) when a patient-uploaded report waits for review |
| Details | expandable-text (placeholder "Details") | — | — | free text (fasting, instructions…) |

- **Status pill clicks:** empty status ("Not Ready Yet") → *Ready All Lab Orders* flow; *Pending approval* → opens the patient-report approval dialog (`GET` pending submission for the orderable value, dialog 96vw × 92vh; on close the plan is re-read with `GET /soap-note/:id`); *Report uploaded* / *Result received* → tooltip "View report", opens the read-only result drawer (`app-orderable-value-form`, `GET /orderable-value/:id`; error toast "Could not load result details").
- **Add paths:** the **Add Lab Order** button opens the add menu (**Add from search** / **Add from favorites**). **Add from search** first opens [Common Lab Orders](#common-lab-orders-app-common-lab-order-template-dialog); its footer **Search other lab orders →** opens the free [Lab test search](#lab-test-search-dialog-add-lab-order--edit-lab-order). Clicking the Name/Code cell of an existing row opens the search directly ("Edit Lab Order").
- **Rules:** duplicates by catalog id are prevented in Common Lab Orders (already-selected tests show ticked); search results replace name+code and set `globalLabTestCatalogId`, `ccsId`, `globalLabTestCatalog` {name, refLabDisplayName, refLabCode, labTestCode}; `orderPdfInvalidated('lab')` fires on any change so the cached lab PDF is regenerated next time.
- **API:** `POST/PATCH/DELETE /lab-order[/:id]`, `POST /lab-order/delete-many`, `PATCH /lab-order/order`; search `GET /lab-order/labtest-search?query=`; PDF `GET /reports/get-all-lab-orders-pdf/:soapNoteId` → `{pdfUrl}` (toast "Lab orders PDF generated (all on one document)"; errors "No lab orders found", "Failed to generate PDF", "Visit Note ID not found").

### Lab test search dialog ("Add Lab Order" / "Edit Lab Order")

- **Component:** `app-generic-search-select-dialog` (980px, max 85vh).
- **Layout:** title; **Current** card (edit only: Name, LOINC); search bar (placeholder **"Search by name or LOINC"**, spinner while fetching); results table with columns **LOINC · Name · <reference-lab vendor> Name · <reference-lab vendor> Code**; footer **Cancel**.
- **Behaviour:** debounce 250 ms; min 2 characters (hint "Type at least 2 characters to search."); first row pre-selected; ↑/↓ move, Enter picks; click picks. Empty: **"No matches found."** + empty action **Add a custom lab order** with hint "Can't find the lab test you are looking for? You can still add it to this order." Error: "Search is unavailable right now. Please try again." Loading "Loading...".
- **Kit mapping:** `dialog` + `combobox` (table results) → **NEW: `searchPickerDialog`** (keyboard-navigable result table, current-item card, empty-state action).

### Add Custom Lab Test (`app-add-custom-lab-test-dialog`)

- **Entry:** lab search → no results → **Add a custom lab order** (opens with the typed query as Name). 1040px.
- **Notice:** "**This is saved as a Pending Review entry.** It's usable on this order right away, and your organization's superadmins are emailed immediately so it can be confirmed."
- **Fields:** Name * (`cc-input`, required); Lab Test Code (LOINC) * (placeholder "e.g. 58410-2", required; live check 350 ms debounce: "Checking this code..." / hint "We'll verify this against LOINC during review."); optional *results* panel (`app-orderable-resultables-panel`) with **Generate** (AI) to propose result rows (name, abbr, value type, unit, normal/warn ranges, option set). Error "Could not generate results. Add rows manually if needed."
- **Duplicate handling:** LOINC already exists → banner "**A lab test with this LOINC code already exists:** <name>. Are you looking for this test?" [**Use this entry**]; existing *pending* custom entry → "<name> has already been submitted and is awaiting approval. A superadmin is reviewing it now, so it won't be added to the catalog a second time. You can still put it on this order — it will link to that same pending entry." [**Add it to this order**]; same *name* with another LOINC (checked on Create) → "<name> already exists with LOINC <code>, not the code you entered. Do you want to use that test instead?" [**Yes, use this entry**] [**No, mine is different**].
- **Actions:** **Cancel**; **Create** (label "Checking..." / "Adding..." while busy; disabled until valid and no duplicate) → `POST /lab-order/catalog/custom {name, labTestCode, abbr?, resultables?}` → returns a catalog entry used for the order. Error "Could not add this lab test. Please check the details and try again."
- **API:** `GET /lab-order/catalog/check-loinc?code=`, `GET /lab-order/catalog/check-name?name=`, `POST /orderable/generate-resultables`, `POST /lab-order/catalog/custom`.
- **Rules:** custom catalog entries enter a superadmin approval queue (`/custom-lab-test-catalogs` approve screen in settings — out of scope).

### Common Lab Orders (`app-common-lab-order-template-dialog`)

- **Entry:** **Add Lab Order** (default add path for labs). 1100px "compact checklist" panel.
- **Purpose:** one-click toggle of the clinic's frequently ordered tests, laid out like a paper requisition.
- **Layout:** header **Common Lab Orders** / "Click items to immediately add or remove them from the plan."; search (placeholder **"Search by name, <reference-lab vendor> code, or LOINC..."**) with a **"N Selected"** badge; body = paged "PDF-like" columns (20 rows × 4 columns per page; `Page x of y` with ‹ ›) of **group headers** (upper-case group name) and **test rows** (checkbox ✓, reference-lab code or `-----`, name + secondary reference-lab display name, LOINC or `-----`; tooltip shows <reference-lab vendor> Name / <reference-lab vendor> Code / Lab Test / LOINC Code); footer **Search other lab orders →** and **Done**.
- **States:** loading "Loading requisition templates..." (spinner); empty "No matching lab orders found."
- **Behaviour:** toggling a test **immediately** adds a new lab-order row (toast `Lab order "<name>" added`) or deletes it (`DELETE /lab-order/:id` if saved; toast `Lab order "<name>" removed` — shown as an *error-styled* toast). No confirm.
- **API:** `GET /common-lab-orders` (groups with items `{globalLabTestCatalogId, globalLabTestCatalog{name, refLabDisplayName, refLabCode, labTestCode}}`). Group management (`POST/PATCH/DELETE /common-lab-orders`, `POST /common-lab-orders/resolve-catalog`, `app-common-lab-order-group-edit-dialog`) belongs to Settings (`SETTINGS_TAB_COMMON_LAB_TESTS`, `COMMONLABORDER_*_RECORD`).
- **UX notes:** remove uses a red "error" toast for a normal action; immediate writes with no undo; paging a checklist instead of scrolling.
- **Kit mapping:** `dialog` + `multiple` (checkbox chips) → **NEW: `quickPickChecklist`** (grouped, searchable, paged multi-select that writes immediately).

### Imaging section (`imagingOrders`)

- **Config:** title **Imaging Orders** (icon `radiology`), add **Add Imaging Order**, add menu **Add / Add from favorites**, `showDiagnosis`, `showFavorite`, bulk delete. Empty **"No imaging orders added"**.
- **Header buttons:** **Ready All Imaging Orders** (green), **View PDF** ("View Imaging Orders PDF (generates if not yet created)", read-only allowed), link group.
- **Fields:**

| Label | Control | Req | Validation | Options / shown-when |
|---|---|---|---|---|
| Imaging Type | select | ✓ | — | clinic list `GET /imaging-type` (name) |
| Body Part | text (placeholder "Body part") | ✓ | block-save: **"Enter both imaging type and body part."** when only one of the two is filled | — |
| Mammogram Type | select | — | — | **Screening / Diagnostic**; shown only when the imaging type name is "mammography"; defaults to Screening |
| Details | expandable-text | — | — | — |
| With ultrasound if needed | checkbox (extended row) | — | — | mammography only |

- **Display name rule:** `<type> (Screening|Diagnostic) — with ultrasound if needed: <body part>`.
- **API:** `/imaging-order` CRUD + `delete-many` + `order`; PDF `GET /reports/get-all-imaging-orders-pdf/:soapNoteId` (toast "Imaging orders PDF generated (all on one document)").

### Procedures section (`procedureOrders`)

- **Config:** title **Procedure Orders** (icon `medical_services`), add **Add Procedure Order**, add menu **Add from search / Add from favorites**, `showDiagnosis`, `showFavorite`. Empty **"No procedure orders added"**. Header: **Ready All Procedure Orders**, link group.
- **Fields:** **Name** (lookup-dialog, required, linked indicator → `globalProcedureCatalogId`), **Code** (lookup-dialog, SNOMED code), **Details** (expandable-text).
- **Procedure search dialog:** generic search-select, title **Add Procedure / Edit Procedure**, placeholder **"Search by name or SNOMED code"**, columns **Code · Name**, min 2 chars, "No matches found."; `GET /procedure-order/search…` (`searchSnomedProcedures`). Picking sets name/code and clears the catalog id.

### Referrals section (`referralOrders`)

- **Config:** title **Referral Orders** (icon `transfer_within_a_station`), add **Add Referral Order**, add menu **Add / Add from favorites**, `showDiagnosis`, `showFavorite`. Empty **"No referral orders added"**. Header: **View PDF** ("View Referral Orders PDF (generates if not yet created)", read-only allowed), link group. (A **Send All Referral Orders via Email** action exists in code: confirm "Send all referral orders PDF via email?" [Send] → toast "Referral orders sent successfully to <address>"; not in the header list.)
- **Lead row above the list:** **Patient ZIP** (read-only; patient's 5-digit ZIP or "—") and **Radius** select **5 / 7 / 10 / 15 miles** (default 5) — used to filter the provider directory search.
- **Fields:**

| Label | Control | Req | Notes |
|---|---|---|---|
| Specialist | select | ✓ | provider taxonomies `GET /provider-taxonomy` |
| Referred To | autocomplete (provider) | — | `app-provider-autocomplete` searching the national provider directory `GET /nppes/providers` with `{taxonomy: <specialist name>, zip, radius}`; dropdown rows show name, NPI and address; selecting fills `referredTo` |
| Details | expandable-text | — | — |

- **API:** `/referral-order` CRUD; PDF `downloadAllReferralOrdersPdf(soapNoteId)` (toast "PDF generated successfully"); email `sendAllReferralOrdersEmail(soapNoteId)`.
- **UX notes:** referrals have no "Ready" step (not orderable through the confirmation dialog).

### Recommended Vaccinations section (`vaccinations`)

- **Config:** title **Recommended Vaccinations** (icon `vaccines`), add **Add Vaccination**, add menu **Add / Add from favorites**, `showDiagnosis`, `showFavorite`. Empty **"No vaccinations added"**. Header: **Ready All Vaccinations**, link group.
- **Fields:** **Vaccination Type** (select, required; `GET /vaccination-type`), **CVX** (select; disabled until a type is chosen; options `<cvxCode>-<display>` from that type's `cvxCodes`), **Details** (expandable-text).
- **API:** `/vaccination-order` CRUD (+ `getByPlan`, `getBySubjective`). Diagnosis links for vaccinations come back as `VaccinationToDiagnosis[]`.
- **Note:** administration status (`COMPLETED / ENTERED_IN_ERROR / NOT_DONE`) and not-given reasons (`PATIENT_REFUSED, MEDICAL_CONTRAINDICATION, VACCINE_ALLERGY, VACCINE_UNAVAILABLE, ALREADY_IMMUNE, PATIENT_ILL, RELIGIOUS_OBJECTION, OUT_OF_STOCK`) exist as shared enums but are not fields of the plan's *recommended* vaccination rows; they belong to the master vaccination list / administration record (PHR).

## Plan — Prescribed Medications section

- **Route / entry:** both plan layouts (drawn first in the flat layout). Config key `medications`, title **Prescribed Medications** (icon `medication`), add **Add Medication**, first column frozen, bulk delete, `showDiagnosis`, `showFavorite`. Empty **"No medications added"**.
- **Roles:** editors; favourites ★ only with `SOAPNOTE_EDIT_PROVIDER_FIELDS`; e-prescribing requires the user to be an e-Rx prescriber (server side; not checked in the client).
- **Purpose:** the medications the provider prescribes/continues in this visit, with AI safety checking, catalog coding and two-way sync with the external e-prescribing system.
- **Add menu:** **Add from search** (RxTerms dialog, multi-pick) · **Add from favorites** · **Add from master list (PHR)** (shown when "master logic" is on — in code this flag is a function reference, so it is always truthy) · **Add from current medications** (hidden for order-only notes).
- **Header buttons** (coloured pills; overflow when space runs out):

| Button | Shown when | Action |
|---|---|---|
| **Verify Medications & Codes** (blue, `search`) | ≥1 row | AI/catalog code verification → [Select Medications & Codes](#select--codes-verification-dialog-app-clinical-selection-dialog) |
| **Export** (sky, `upload`) "Export to Master Medication List" | master logic; allowed read-only; disabled for read-only auth | generic export dialog (960px) to the patient's PHR medication list; default source **Prescribed** |
| **Import** (sky, `download`) "Import from Master Medication List" | master logic | generic import dialog **Import from Master Medication List** ("Select the medications or no-current-medications status you want to import."; columns Frequency, Route, Dose, Instructions, Duration, Duration Unit, Category, Medication Code, NDC, Start Date, End Date) → `POST /medication` per pick → "Imported N medications successfully" / "Failed to import some medications. Please try again." |
| **Import Current Meds** (sky, `move_to_inbox`) "Import current medications from this visit note" | not order-only | import dialog pre-loaded with the Subjective current medications ("Import Current Medications" / "Select the current medications from this visit note to add to prescribed medications.") |
| **Review Medications** (orange, `rate_review`) | any row ERROR/WARNING | [Review Medications dialog](#review-medications-dialog-app-medication-review-dialog) |
| **Regenerate** (red, `refresh`) "Regenerate Safe Medications" | any row ERROR/WARNING | AI regeneration of unsafe meds (SSE) |
| **E-Prescribe** (green, `medication`) "Open <e-Rx vendor>"; label **Loading...** while preparing | always (in header) | [E-prescribing flow](#e-prescribing-flow-and-e-prescription-dialog-app-e-prescription-dialog) |
| **Sync <e-Rx vendor>** (indigo) "Get current <e-Rx vendor> encounter for patient" | always | pulls the current e-Rx encounter → toasts "Processed: N medication(s), Deleted: M medication(s)" / "No medications to sync"; error "Failed to get current encounter from <e-Rx vendor>"; then reloads plan meds |
| Link ICD-10s with Plan (Relink All / Link only unlinked orders) | ≥1 row, not order-only | AI linking |

- **Fields (card grid, rows as laid out):**

| Row | Label | Control | Req | Options / validation / behaviour |
|---|---|---|---|---|
| 1 | **Name** | lookup-dialog (RxTerms) "Click to search and select" | ✓ | linked indicator + linked details (catalog name/code) when `globalMedicationCatalogId`; "retired" marker when the catalog entry `isRetired`; **safety indicator** (icon + tooltip prefixed "CRITICAL SAFETY ISSUE: " / "SAFETY WARNING: " / "SAFETY CONSIDERATION: " + reason; extra reason "Also on Current Medications (Entered)." when the same name+route is on the Subjective current meds); **↻ Generate an alternative** button |
| 1 | **Code** | lookup-dialog | — | RxNorm code (`medicationCode`) |
| 2 | **Status** | select (disabled) | — | e-Rx status: Active · Current Medication · Discontinued · Archived · Queued · Canceled |
| 2 | **Route** | select | — | Oral · Iv · Im · Subcutaneous · Inhalation · Topical · Rectal · Vaginal · Sublingual · Buccal · Transdermal · Nasal · Ophthalmic · Otic · Intradermal · Epidural · Intrathecal · Other |
| 2 | **Instruction** | select | — | None · With Meals · Before Meals · After Meals · With/Before/After Breakfast · With/Before/After Lunch · With/Before/After Dinner |
| 3 | **Frequency** | select | — | Once Daily · Twice Daily · Three Times Daily · Four Times Daily · Every Other Day · Weekly · Twice Weekly · Monthly · As Needed · Stat · Custom (`SCHEDULED`) |
| 3 | **Timing frequency** / **Timing period** | number | conditional | shown when frequency is a preset, As Needed or Custom (hidden for Stat/empty); presets auto-fill (e.g. Twice Daily = 2 / 1 / day; Every Other Day = 1 / 2 / day; Twice Weekly = 2 / 1 / week); editing timing re-derives the frequency (matches a preset → that preset, else Custom). Required: Custom always; As Needed only if any timing field is filled. Block-save messages: **"Custom frequency requires timing frequency, timing period, and timing period unit."** / **"When any timing field is set for As Needed, timing frequency, timing period, and timing period unit are all required."** (toasted on Done) |
| 3 | **Timing period unit** | select | conditional | second · minute · hour · day · week · month · year (UCUM `s/min/h/d/wk/mo/a`) |
| 4 | **Duration** | "length" (number + unit) | — | units Days · Weeks · Months · Years · Continue; display "For N days" or "Continue" |
| 4 | **Category** | select | — | Cardiology · Endocrinology · Neurology · Psychiatry · Pulmonology · Gastroenterology · Nephrology · Urology · Gynecology · Dermatology · Hematology · Rheumatology · Immunology · Oncology · Infectious Disease · Pain Management · Allergy · Ophthalmology · Otolaryngology · Pediatrics · Geriatrics · Emergency Medicine · Critical Care · Anesthesiology · Other |
| 4 | **DAW/SP** | select | — | SP (substitution permitted, default) · DAW (dispense as written) |
| 4 | **NDC** | text | — | — |
| 5 | **Dose quantity** | number | — | — |
| 5 | **Dose unit** | select | — | 86 units: Ampule … Wafer (full list in Entities); labels like mg, mL, g, kg, L, mEq, mm, fl oz, gal, oz, pt, qt, lb, tsp, tbsp; others title-cased (Tablet, Capsule, Puff, Spray, Patch …) |
| 5 | **Request status** | select (disabled) | — | Active · On hold · Cancelled · Completed · Entered in error · Stopped · Draft · Unknown |
| 5 | **Request intent** | select (disabled) | — | Proposal · Plan · Order · Original order · Reflex order · Filler order · Instance order · Option |
| 6 | **Patient Reported?** | select (disabled) | — | Yes / No (display "-" when unset) |
| 7 | **Notes** | expandable-text | — | mark-as-safe justifications are appended here |
| 8 | **Dispense quantity** | number | — | auto-calculated (below) |
| 8 | **Dispense unit** | select (disabled) | — | always copies Dose unit |
| 8 | **Expected supply days** | number | — | warning **"Supply (N days) exceeds duration (M weeks)"** when supply > duration |
| 8 | **Refills allowed** | number | — | — |

- **Calculations (from code):** after any change to frequency/timing/dose/dispense/supply: dispense unit := dose unit; `dailyRate = timingFrequency ÷ (timingPeriod × unitDays)` (unit days: s 1/86400, min 1/1440, h 1/24, d 1, wk 7, mo 30, a 365; Stat → none); `dailyDose = doseQuantity × dailyRate`. If the user last edited **supply days** → `dispense = ceil(supplyDays × dailyDose)`; if last edited **dispense** → `supplyDays = max(1, round(dispense ÷ dailyDose))`; otherwise the remembered anchor wins, else supply days if present, else dispense.
- **Row rules:** medications synced from the e-Rx system (`eRxVendorPrescriptionId` + `syncMedicationStatus = SYNCED`) are **read-only**; archived e-Rx meds (`markedDeletedAt`) are **inactive** (grey `#f3f4f6`). Delete of an e-Rx medication asks **Archive Medication** — "To permanently delete, please use <e-Rx vendor> (recommended). Alternatively, you can archive by clicking Archive." [Archive] (`PATCH /medication/:id/archive`); an archived one offers **Restore Medication** — `Are you sure you want to restore "<name>"?` [Restore] (`PATCH /medication/:id/restoreMedication`). Other meds delete normally. Controlled medications (`medType = CONTROLLED`) need an extra confirmation when kept from an AI draft (see Order section cards).
- **e-Rx sync status icon (custom row action `syncStatus`):** `DEFAULT` → `cancel` orange "Not synced"; `NOT_SYNCED` → `warning` yellow "Not allowed without sync" (row grey); `SYNCED` → `check_circle` green `Synced from <e-Rx vendor> as "<name>"` / "Synced successfully from <e-Rx vendor>"; `ALLOW_WITHOUT_SYNC` → `check_circle_outline` yellow "Allowed without sync". Clicking opens a small menu: DEFAULT/NOT_SYNCED → **Allow without sync**; ALLOW_WITHOUT_SYNC → **Don't allow without sync**; SYNCED → nothing. Choosing asks **Confirm Status Change** — `Are you sure you want to allow "<med>" without sync?` (or "don't allow") [OK] → `POST /<erx-vendor>/update-medication-status/:medicationId {status}` → "Medication status updated successfully" and a reload (via `get-encounter`).
- **Manual-edit tracking:** adding a row or changing name/route/frequency/instructions/length/category/notes/timingOfAction (or restoring an archived row) emits `medicationEditedManually(true)`; a safety check resets it. Used by the shell to know whether the AI-generated meds were touched.
- **API:** `/medication` CRUD (`POST`, `PATCH /:id`, `DELETE /:id`, `POST /delete-many`, `PATCH /order`), `PATCH /:id/archive`, `PATCH /:id/restoreMedication`, `GET /medication/rxterms/search?q=`, `/rxterms/forms?drugName=`, `/rxterms/strengths?drugName=&form=`, `GET /medication/catalog/check-rxnorm?code=`, `/catalog/check-name?name=`, `POST /medication/catalog/custom`, `POST /medication/search-candidates {medications}`; AI `POST /soap-note/:id/check-medication-safety` and `/regenerate-medications` (both via `postOrSse` = streamed server-sent events with progress phases).
- **UX notes:** 22 fields per medication card, 5 of them disabled/system-owned; e-Rx status, request status/intent and "Patient Reported?" are shown as disabled selects (noise); three different "sync" notions (row sync icon, *Sync <e-Rx vendor>* header button, hidden *Sync <e-Rx vendor> Medications*); safety, coding and e-Rx states all compete on the Name cell.
- **Kit mapping:** card list → **NEW `recordCardList`**; frequency+timing → **NEW `dosingSchedule`** (preset or custom rate with derived quantities); safety → `status` + **NEW `safetyIndicator`**; sync icon → `status` (dot) + menu.

### RxTerms medication search ("Add Medication", `app-add-medication-rxterms-dialog`)

- **Entry:** **Add from search** / **Add Medication** (multi-select) or clicking the Name/Code cell of an existing row (single-select, query pre-filled). 720px, autofocus on the search input.
- **Layout:** header **Add Medication** with chips of the picks (✕ to remove); search input (placeholder **"Search by name, synonym or RXCUI"**, clear ✕); result list of drug names; expanding a drug loads its **Form** chips then **Strength** chips (spinner while loading; the best match for the query is starred "Best match for your search"); strengths already on the plan are disabled; footer hint "Pick one or more strengths" / "N selected", **Cancel**, **Save (n)**.
- **States:** "Type at least 2 characters to search." · "Search failed. Try again." · "No medications match".
- **Result:** each pick (RXCUI) becomes a new row: name = full name, code = RXCUI; existing codes are skipped. Custom catalog entries (source CUSTOM) keep their catalog id.
- **Kit mapping:** `dialog` + `combobox` + chips → **NEW `drugPicker`** (drug → form → strength cascade, multi-pick with chips).

### Medication safety widget (`app-medication-safety-widget`)

- **Where:** A&P sticky chrome when on the Plan sub-tab (and inside the plan form), only when the plan has ≥1 medication and the note is editable.
- **Phases & text:** `pending` "Safety check scheduled…" (`schedule`) · `checking` "Checking medication safety…" (spinner, `aria-live=polite`) · `clear` "Medications look safe" (`verified_user`) · `findings` "Safety concerns: N errors, M warnings" (`warning`) · `failed` "Safety check failed" (`error_outline`).
- **Buttons:** **Review** (findings only; tooltip "Review medications with warnings or errors"), **Regenerate** (findings only; "Regenerate alternative medications for warnings or errors"), **Med Safety** (primary; "Run medication safety check"; disabled while checking).
- **Auto-check rule:** whenever the medication list changes and there are unverified changes (fingerprint differs from the last check) or an existing ERROR/WARNING, the widget goes `pending` and a **quiet** check runs after **5 s** (no progress dialog). A newer edit cancels the pending/in-flight quiet check. The last successful check's fingerprint is stored per note (`medicationSafetyCheckState`).
- **Manual check:** progress dialog "Checking Medication Safety..." (expected duration by AI model: Basic 8 s, Intermediate 16 s, Advanced 30 s, Advanced-3 35 s, Fusion 40 s). Toasts: warning "<diagnosis names> has/have safety concerns. Please review the highlighted items." · success "All medications are safe for this patient" · error "Failed to check medication safety. Please try again." (all scoped "… for <diagnosis>" when run from a diagnosis group).
- **Finalize gate (from code, used by the shell):** a pre-finalize "offer" confirm can ask the user to **Check Medications Safety** or **Review Medications** (cancel "Close").
- **API:** `POST /soap-note/:id/check-medication-safety {llmModel, medicationIds?, addendumMode?, medications?}` (SSE); result sets each med's `safetyStatus` (SAFE / CONSIDERATION / WARNING / ERROR) and `reasonForUnsafety`.
- **Kit mapping:** **NEW `aiCheckStatusBar`** (phase-driven status line with primary re-run and follow-up actions).

### Medication safety dialog (`app-medication-safety-dialog`)

- **Entry:** click the safety icon on a medication's Name. 450px.
- **Content:** header icon + title **Critical Safety Issue** (ERROR) / **Safety Warning** (WARNING) / **Safety Consideration** (CONSIDERATION); medication name; reason text; **Add Comments (Required)** — field label "Why is this medication safe for this patient?", placeholder "Please provide justification for marking this medication as safe...", required, max 500.
- **Actions:** **Remove Medication** (removes the row) · **Mark as Safe** (validation "Reasoning is required to mark this medication as safe.") → `PATCH /medication/:id {safetyStatus: SAFE, reasonForUnsafety: null, notes: "<old notes>\n\n<comment>"}`.

### Review Medications dialog (`app-medication-review-dialog`)

- **Entry:** widget **Review**, header **Review Medications**, or the finalize gate. 800px. Title "Review Medications" or "Review Medications for <diagnosis>". Info toast when nothing to review: "No medications with warnings or errors to review."
- **Layout:** info line "Review medications with safety warnings or errors. Add comments for each medication you want to mark as safe."; **Select All** checkbox (indeterminate when partial); one card per ERROR/WARNING medication: checkbox, name, badge ERROR/WARNING/CONSIDERATION, reason ("No reason provided"), textarea **Add Comments (Required if marking as safe)** (max 500).
- **Actions:** **Cancel** · **Mark Selected as Safe** · **Mark All as Safe** — each selected/all item needs a comment ("Reasoning is required to mark this medication as safe."). Progress "Marking medications as safe..."; result toast "Successfully marked N medication(s) as safe." or "Marked N medications as safe. M errors occurred."
- **Kit mapping:** `dialog` + checklist of `card`s with required justification → **NEW `attestationReview`** (bulk acknowledge findings with mandatory reason).

### Alternative Medications dialog (`app-medication-alternative-dialog`)

- **Entry:** ↻ "Generate an alternative" on a medication's Name → AI call `POST /soap-note/:id/regenerate-medications {llmModel, isAlternateGeneration: true, specificMedication}` (progress "Generating Alternative Medications...").
- **Layout (1200px):** title **Alternative Medications** (`autorenew`), subtitle "Select an alternative for: **<name>**"; **Original Medication** card (name, "frequency • route", instructions); **Alternative Options** table — select radio · Name · Frequency · Route · Instructions · Duration · Notes ("No notes") · Timing of Action ("N/A").
- **Actions:** **Cancel** · **Replace Medication** (disabled until a row is chosen) → `PATCH /medication/:id` with the alternative's name, code, frequency + timing, category, route, instructions, length, notes, timingOfAction, diagnoses, `safetyStatus: SAFE`.
- **Errors:** "No alternative medications — No alternative medications were found for this medication." · "Error generating alternatives — Failed to generate alternative medications. Please try again." · "Could not replace medication — The alternative medication was not saved. Please try again."
- **Related:** header/widget **Regenerate** → `POST /soap-note/:id/regenerate-medications {llmModel, medicationIds?, addendumMode?, medications?}` (progress "Regenerating Safe Medications..."; a retry dialog appears on failure) — replaces unsafe meds in place.

### "Select … & Codes" verification dialog (`app-clinical-selection-dialog`)

- **Entry (plan):** **Verify Medications & Codes** (entity `medication`) and the code path *Verify Lab Orders & Codes* (entity `lab`). Shared with the diagnosis verification flows (Part B documents the diagnosis variant: consensus levels, billable column, vector scores).
- **Pre-checks:** waits for pending row saves ("Medications are being saved, trying again in 5 seconds..." / "Lab orders are being saved, …"); skips e-Rx-synced meds ("No medications found to verify (synced <e-Rx vendor> medications are skipped)"); progress "Verifying Medications & Codes..." / "Verifying Lab Orders & Codes..." (~8 s); no candidates → "No medication codes found for any medications" / "No lab codes found for any lab orders".
- **Layout (1200px, sticky header/footer):** title **Select Medications & Codes** / **Select Lab Orders & Codes**; Expand/Collapse all; one expansion panel per order: original name + code → (arrow) → "Replaced by" chosen candidate or "Keep Original"; inside a table **Replace By** (radio) · **Medication / Lab Test** · **Medication Code / Lab Test Code**; match tags *AI*, *Vector*, *Exact Code*, *Exact Match*; medications: initial 5 results, **View More** pages of 5; empty "No medication codes found" / "No lab codes found". Footer **Cancel** / **Confirm** ("Updating...").
- **Writes:** per changed row `PATCH /medication/:id {name, medicationCode, globalMedicationCatalogId}` or `PATCH /lab-order/:id {name, labTestCode, globalLabTestCatalogId}` (+ orderable links). Source: `POST /medication/search-candidates`, `POST /soap-note/:id/search-clinical-items {entityType: "lab", items, useLLM: false, searchMode: "name"}`.
- **Kit mapping:** **NEW `codeReconciliationDialog`** (per item: keep original vs pick a coded candidate, with match-quality tags).

### E-prescribing flow and E-Prescription dialog (`app-e-prescription-dialog`)

- **Entry:** Medications header **E-Prescribe** (button shows **Loading...** while the steps below run).
- **Flow before the dialog (from code):**
  1. `GET /soap-note/:id` → patient id (error "Patient ID not found in soap note"; "Failed to fetch soap note information").
  2. **No-known-allergy sync:** if the note says NKA/NKDA and the patient's master clinical fields do not → opens **Export NKA to Master Allergy List** / **Export NKDA to Master Allergy List** (generic export dialog). If not exported → error toast "NKA could not be synced. Continuing without updating allergy records."
  3. **Allergy sync:** compares the note's allergies (`GET /allergy` by soap note) with the master allergy list (`GET /master-allergy-list?patientId…`); if any substance is missing or different → **Export to Master Allergy List** dialog; if declined → "Allergy information could not be synced. Continuing without updating allergy records."
  4. `POST /<erx-vendor>/create-patient-encounter-with-allergies/:soapNoteId` → toast "Encounter created in <e-Rx vendor>. N allergies added." / "Encounter updated in <e-Rx vendor>. N allergies added." / info "Encounter already exists. N allergies added."; on failure warning "<message> Opening e-prescription dialog anyway." (default "Failed to create patient/encounter in <e-Rx vendor>.").
  5. `GET /patients/:patientId` → external e-Rx patient id → open the dialog (95vw × 90vh, max 1400×900).
  6. **On close:** `GET /<erx-vendor>/get-encounter/:soapNoteId` (toast "Sync complete: N medications processed, M orphaned medications deleted." when something changed) then `GET /soap-note/:id` to reload the plan medications (e-Rx prescriptions come back as synced rows).
- **Dialog layout:** header **E-Prescription** "- <patient name>"; right side: **Allergies: N added, M failed** / **Allergies: N allergies added** (green or red) → popover **Allergy Status** (cards: allergy code, type, *Synced*/*Failed* tag, name, "Reaction:", "Allergy / Intolerance:"; empty "No allergies were processed"); **Pharmacy** → popover **Pharmacy Information** (pharmacy name, "Phone:", "Fax:", "Address:" from the patient's pharmacy history; empty "No pharmacy information available"); **Medication** → popover **Medications** (loading "Loading medications..."; cards: code, an e-Rx tag when the med already exists there, DAW/SP tag, name, dose, route/frequency/instruction line, duration, dispense/supply/"Refills: n" line, "Notes:"; empty "No medications found for this Visit note"). Body: "Loading session token..." spinner, then the **external e-Rx iframe**. Footer **Close**. Popovers close on backdrop click.
- **Iframe URL:** `<env e-Rx iframe base>/chart/<externalPatientId>/prescriptions?sessiontoken=<token>` with the token from `GET /<erx-vendor>/session-token?newToken=false&soapNoteId=…`. No `postMessage` contract — the app learns about prescriptions only by re-reading the encounter after close. (The guard blocks this third-party host, so the iframe was not observed.)
- **Errors:** missing external patient id → error dialog "<e-Rx vendor> patient ID is required. Please ensure the patient exists in <e-Rx vendor>." then the dialog closes; token failure "Failed to fetch session token. Please try again." / "No session token received from API" (dialog closes). Unused code paths: create the external patient (`POST /<erx-vendor>/create-patient/:patientId`) and link the prescriber to the practice (`POST /<erx-vendor>/prescriber-to-practice/:userId?soapNoteId=` — "Failed to link prescriber to practice. Opening prescription interface anyway.").
- **Other e-Rx actions (code paths):** **Sync <e-Rx vendor> Medications** — confirm "This will sync <app> medications with <e-Rx vendor> E-prescription medications. Are you sure you want to continue?" [Sync] → `POST /<erx-vendor>/syncMedicationsFrom<e-Rx vendor>/:soapNoteId` → success/warning toast ("Some medications were not synced from <e-Rx vendor>") / "Failed to sync medications" / "Error syncing medications. Please try again."; **Get Encounter** (`GET /<erx-vendor>/get-encounter/:id`); **Show Prescription Details** (below); allergy lookup for the subjective allergy field `POST /<erx-vendor>/searchAllergy?soapNoteId= {name}`.
- **UX notes:** five sequential network steps and up to two export dialogs before the prescriber sees the e-Rx screen; success depends on master-list hygiene; no live status of prescriptions while the iframe is open.
- **Kit mapping:** `dialog` (full screen) + **NEW `embeddedPartnerFrame`** (token-authenticated third-party iframe with side popovers of local context and refresh-on-close).

### Prescription Details dialog (`app-show-prescription-details`)

- **Entry:** code path `showPrescriptionDetails` → `GET /<erx-vendor>/getPrescriptionDetails/:soapNoteId`. 95vw × 90vh.
- **Content:** title **Prescription Details**; header line "Patient: <name> | … | … yrs" — **defect:** the MRN and age in this line are hard-coded literals in the template, not the patient's data; "Provider: <doctor name>"; table **Drug Name · Strength/Form · Instructions · Status · Pharmacy · NDC · RxNorm** — status "Approved by Provider" (green) when the e-Rx record has an approver, else "Pending Approval From Doctor" (red); "N/A" for blanks. Footer **Close**.

## Order ↔ diagnosis linking

Every order (lab, imaging, procedure, referral, medication, vaccination) carries an ordered list of linked diagnoses (`diagnoses[] {diagnosisId, name, icd10Code, orderNo, type}`; vaccinations use `VaccinationToDiagnosis[]`) plus an optional **external diagnosis** (`externalDiagnosisName`, `externalDiagnosisICD10Code`) for a diagnosis that is not on this note. Diagnosis 1 is the **primary** (claim pointer). Order-only notes hide all linking UI (`showDiagnosis` is forced off).

**Rules (from code)**
- An order counts as *linked* when it has ≥1 non-deleted diagnosis link **or** an external diagnosis; deleted rows and rows unticked in an AI draft are ignored.
- Max **4 diagnoses per order** ("An order holds up to 4 diagnoses, the most a claim line carries."); medications are unlimited.
- The first linked diagnosis decides the order's group in the A&P view and in the note PDF.
- Finalizing with unlinked orders asks: "There are orders that are not linked to diagnosis." + grouped list (`Medications:` / `Lab orders:` / `Imaging orders:` / `Procedures:` / `Referrals:` / `Vaccinations:` with "- <item>" lines) + "Are you sure you want to Finalize?" *(shell uses this)*.
- Deleting a diagnosis that has orders: "<dx> is linked to the following orders." + list + "Do you want to delete it anyway?"; ruling it out: "… Ruling it out will unlink these orders. Continue?" *(assessment side, Part B)*.
- After AI linking, a warning toast lists what is still unlinked: "N orders are not linked to a diagnosis. Link them from the order row, or add the diagnosis they belong to."

### Manage Linked Diagnoses (`app-diagnosis-management-dialog`, per order)

- **Entry:** 🔗 icon on an order card (disabled in read-only / inactive rows). 1200px.
- **Layout:** title **Manage Linked Diagnoses**; table **Order** (drag handle, active rows only) · **Active** (checkbox) · **Type** (Current / Differential / Problem List / Z-codes pill) · **Diagnosis Name** (+ " - <management action>" and supporting evidence in small text when present) · **ICD-10 Code**; footer row **EXTERNAL**: checkbox + click-to-edit name (diagnosis search autocomplete, placeholder "Search diagnosis...", or "Click here to add external diagnosis") + click-to-edit ICD-10 (input "Enter ICD-10 code", max 20 chars; "-" placeholder "Click to enter ICD-10 code"). Empty "No diagnoses found"; loading "Loading diagnoses...".
- **Actions:** **Cancel** · **Update Diagnoses** ("Updating..."). Result: active diagnoses sorted by drag order → `PATCH /<order-type>/:id {diagnoses, externalDiagnosisName?, externalDiagnosisICD10Code?}` → toast "Diagnoses updated successfully". If the change moves the order to another diagnosis group, the *Move this order?* confirmation runs first.
- **API reads:** `GET /plan/:orderId/diagnoses?orderType=<lab|…>` (candidate list with `isActive`, `sortOrder`), `GET /<order-type>/:id` (external diagnosis). In addendum mode the list comes from the in-memory assessment.

### Link Diagnoses — batch grid (`app-order-diagnosis-batch-dialog`)

- **Entry:** any order list's ⋮ menu → **Link Diagnoses (All)** (`openAllDiagnosesDialog`; opens on that list's type tab, other types with saved orders appear as tabs too); info toast "Save at least one order before linking diagnoses." when nothing is saved yet. 1200px, closes only via Cancel/Save (Esc and backdrop route through "discard?" logic).
- **Layout:** title **Link Diagnoses**; legend "Numbers show the order when an order has several diagnoses. 1 is primary."; **order-type tabs** (Labs · Medications · Imaging · Procedures · Referrals · Vaccinations — colour + icon per type, a count badge "N need a diagnosis" or ✓); column pages (7 diagnosis columns per page, page chips grouped by bucket *Current / Differential / Past / Z-codes / External*); **External diagnosis** popover (search "Search ICD-10 or type a name", **Add** keeps the typed name without a code — "Pick an ICD-10 match, or Add to keep the typed name without a code."; "Added to this grid" list with ✕ to remove unused columns); the grid: one row per order (`#orderNo`, name, warning icon when it has no diagnosis, link summary "1 E11.9 · 2 I10") × one circle cell per diagnosis (click toggles; **click-and-drag fills** along the row or column; the circle shows the rank when an order has several); column header **Link all / Clear all**; row **Order** button opens a **Diagnosis order** drag list ("external diagnoses always come last"); hover read-out line ("<order> × <diagnosis>. Diagnosis 2 (secondary). Click to remove." / "Hover a cell or a column header to see the full diagnosis.").
- **Footer:** "N orders still need a diagnosis" / "Every order has a diagnosis"; **Cancel** (dirty → **Discard changes?** "Your diagnosis links have not been saved." [Discard] [Keep editing]); **Save All** ("Saving…", disabled until dirty) → `PATCH /plan/order-diagnoses {orders: [{orderType, orderId, diagnoses, externalDiagnosis…}]}` → "Diagnoses updated successfully".
- **Notices (5 s):** "N orders were skipped: already 4 diagnoses."; "Removed <code>. It was not linked to any order."
- **Kit mapping:** **NEW `linkMatrix`** — rows × columns toggle grid with drag-fill, rank badges, per-column bulk toggle, paging of columns and keyboard/ARIA support.

### AI order ↔ diagnosis linking

- **Entry:** *Link ICD-10s with Plan* menus (A&P chrome, every order list, Unlinked group ⋮ "Link unlinked orders with AI", per-group *Relink these orders*).
- **Confirmations:** *Relink All?* — "This re-runs diagnosis matching across every <order types> on the plan and REPLACES the existing links with the result. Links you set manually will be discarded, and an order the AI cannot justify will be left unlinked. Continue?" [Relink All]; scoped: *Relink these orders?* — "This re-runs diagnosis matching for the N <types> in this group only and REPLACES their links … Other orders are not touched. Continue?" [Relink these orders]. *Link unlinked* runs without confirmation.
- **Call:** `POST /soap-note/:id/prepare-diagnoses-to-orders {llmModel, relinkAll, orderTypes?, orderIds?}` (progress "Relinking orders..." / "Linking unlinked orders...", ~20 s, not cancellable) → merges `plan` from the response. In addendum mode the preview variant is used (`previewOnly: true`, `soaSnapshot {assessment, plan}`) and links are applied locally. The shell also runs it automatically after plan generation ("Plan linking in progress...") when no order is linked.
- **Kit mapping:** part of **NEW `aiSuggestionPanel`** (run → progress → apply with undo/confirm-replace semantics).

## Favourites (quick picks) and favourite sets

Favourites are personal (per provider) saved order templates for each plan type plus diagnoses; *favourite sets* bundle several favourites (diagnoses + orders) to apply in one click. All favourite services cache their full list for **5 minutes** client-side (`GET /favorite-<type>?page=1&per_page=1000`).

### Favourites overlay (`app-favorites-overlay`)

- **Entry:** ★ on an order row (*toggle mode*: shows "Add current item to favorites") or **Add from favorites** / header ★ (*add mode*: also shows the **Favorite Sets** tab). Anchored overlay as wide as the list, repositions on scroll, closes on outside click or Esc.
- **Roles:** only with `SOAPNOTE_EDIT_PROVIDER_FIELDS` (★ hidden otherwise).
- **Layout:** header **Favorites** ×; tabs **Current Favorites** / **Favorite Sets** (add mode only); "Add current item to favorites" [**Add**/"Adding..."] or "This item already exists in favorites" (toggle mode); search box; **provider filter** dropdown (`group` icon) — label "All providers" / "No providers" / "N of M providers"; options per creator ("You", other providers, *Supervising* badge) with **All / None / Reset**; defaults: own + supervising providers checked; remembered per note; list of item cards (type-specific, below) — click applies it; sets list: name, preview ("Differential Diagnosis: a, b, ... , Lab Orders: …" or "Empty set"), creator, ✎ (own sets), **Create Set**.
- **States:** "Loading..." · "No favorites yet" · "No favorites match the current filter" [**Show all providers**] · "No favorite sets yet" · "No favorite sets match the current filter".
- **Apply (row mode):** re-reads the favourite (`GET /favorite-<type>/:id`) and copies its fields into the row, then triggers the row's blur-save. **Add mode:** creates a new row, fills it and saves it immediately when its required field is present.
- **Add current item:** requires the type's required fields ("Please fill in all required fields before adding to favorites.") and, for medications and labs, a catalog link ("Only medication entries linked to the production catalog can be added to favorites." / "Only lab entries linked to the production catalog can be added to favorites.") → `POST /favorite-<type>`; error "Failed to add favorite". Duplicate check before showing the Add banner (`checkDuplicate`: medication by name+route+frequency+instructions+category+length+DAW+RxCUI+NDC; lab/procedure by name; imaging by body part+type; referral by taxonomy+referred-to; vaccination by type).
- **Favourite payloads:** medication `{name, route, frequency, timingFrequency, timingPeriod, timingPeriodUnit, instructions, lengthUnit, lengthValue, medicationCategory, isDAW, ndc, medicationCode, globalMedicationCatalogId}`; lab `{name, labTestCode, globalLabTestCatalogId}`; imaging `{bodyPart, imagingTypeId}`; procedure `{name, procedureCode}`; referral `{providerTaxonomyId, referredTo, details}`; vaccination `{vaccinationTypeId}`.
- **Item cards (`app-favorite-*-item`):** diagnosis — name "(ICD)" + ✓ when catalog-linked; lab — name + ✓ catalog; medication — name + ✓ catalog + "Route:", "Frequency:", "Instruction:", "Duration:", "Category:", "DAW/SP:", "RxCUI:", "NDC:"; imaging — body part " - <type>"; procedure — name + ✓; referral — specialist " - <referred to>"; vaccination — type name. Each shows the creator ("You" or name).
- **Kit mapping:** **NEW `quickPickOverlay`** — anchored, searchable, filterable-by-owner list of saved templates with "save current as template" and a sets tab.

### Create / Edit Favorite Set (`app-favorite-set-dialog`)

- **Entry:** favourites overlay → Favorite Sets → **Create Set** / ✎. 600px × 85vh.
- **Fields:** **Set Name** (required; placeholder "Enter favorite set name").
- **Sections (collapsible, with counts and a + button):** Differential Diagnosis · Problem List (Known) · Preventive / Administrative · Lab Orders · Medications · Imaging Orders · Procedure Orders · Referral Orders · Vaccinations. **+** opens the [Add favourite picker](#add-favourite-picker-app-add-favorite-overlay); each selected item has a remove button (confirm `Are you sure you want to remove "<name>" from this favorite set?`). Loading "Loading favorites..."; empty "No <type> found".
- **Actions:** **Cancel** · **Save** ("Saving...", disabled without a name). Validation toasts "Please enter a name for the favorite set" / "Please select at least one favorite". `POST /favorite-set` or `PATCH /favorite-set/:id {name, diagnosisIds, labOrderIds, medicationIds, imagingOrderIds, procedureOrderIds, referralOrderIds, vaccinationIds}` → "Favorite set created successfully" / "Favorite set updated successfully"; error "Failed to save favorite set".

### Add favourite picker (`app-add-favorite-overlay`)

- Anchored overlay (600px, max 500px high) titled "Add <type label>" (e.g. "Add Favorite Lab Orders"), search "Search <type label>...", list of not-yet-selected favourites (click adds and closes), empty state.

### Applying a favourite set

- Clicking a set (add mode) → `POST /favorite-set/apply {planId, diagnosisIds, labOrderIds, medicationIds, imagingOrderIds, procedureOrderIds, referralOrderIds, vaccinationIds}` → server creates the rows; the client appends them to the plan arrays (and differential / problem-list / Z-code diagnoses to the assessment) and toasts a summary ("N lab orders, …"). Empty set → info "This favorite set is empty"; no plan → "Plan ID not found"; error "Failed to add items from favorite set". In addendum mode items are built locally with temporary ids. Applied medications start with `syncMedicationStatus = DEFAULT`.

## Orders confirmation dialog (`app-orders-confirmation-dialog`)

- **Entry:** **Ready All Lab Orders / Imaging Orders / Procedure Orders / Vaccinations** header buttons, or clicking a "Not Ready Yet" status pill. Pending row saves are flushed first. 1200px.
- **Purpose:** turn the clinician's free orders into **orderables** (the clinic's performable tests/services) so they can be collected, resulted and billed — "Mark <type> orders as ready by linking them to a system <type> test. Create a new system <type> test with the + button if needed."
- **Flow:** `POST /order/suggest-orderables/ {orders: [ids], orderType}` returns each order with a suggested orderable (AI/catalog match, `confidenceLevel` HIGH/MEDIUM/LOW colours the row number) → if nothing needs a decision, a **Success** dialog "Orders finalized successfully" closes it immediately.
- **Layout:** title (type icon + "Lab Orders" / "Imaging Orders" / "Procedure Orders" / "Vaccination Orders"); info box; table **Orders to Process** (number circle, order name, status pill, details) · **Available Test** (`api-select-v2` over `GET /orderable?filters={"orderableType":"<TYPE>"}`, placeholder "Choose a lab test..." / "Choose an imaging test..." / "Choose a procedure..." / "Choose a vaccination...", **+** "Create a new lab test" … opens the orderable form drawer pre-filled from the order; lock notes "Test selection locked - order is already linked to a service instance" / "Test selection locked - please reset readings in order to change selected system test").
- **Row status pill:** **Service Linked** (orange) · **Reading Added** (purple) · **Ready** (blue) · **Not Ready** (grey).
- **Actions:** **Cancel** · **Confirm & Proceed** (disabled until every editable row has a test) → (edit mode only: confirm "Are you sure you want to confirm these <type>? This action is irreversible and will reset any readings and uploads associated with these orders.") → `POST /order/confirm-orderables {orders, orderType}` (rows with readings are skipped) → Success "<Type> finalized successfully" / Error "Failed to finalize <type>. Please try again or contact support if the problem persists." On success each row gets `orderableId`, `orderable`, `orderableValue` (status → *Awaiting*).
- **Rules:** rows that already have readings or a linked service instance are read-only; in addendum mode locally-added rows (`addendum-temp-…`) are not sent and get status *Awaiting* locally.
- **Kit mapping:** `dialog` + `dataTable` with an inline `combobox` per row → **NEW `orderBasketReview`** (map each requested item to a fulfillable catalog item, create-new inline, confirm all).

## Order PDFs

- **Entry:** list headers **Orders** (labs) / **View PDF** (imaging, referrals); allowed in read-only.
- **Behaviour:** if the note already has the PDF URL (`labOrdersPdfUrl`, `imagingOrdersPdfUrl`, `referralOrdersPdfUrl`, `allOrdersPdfUrl`) it opens in the editor's **preview document panel** (title "Lab Orders PDF" / "Imaging Orders PDF" / "Referral Orders PDF" / "Order PDFs", with the note date); otherwise it is generated first (`GET /reports/get-all-lab-orders-pdf/:id`, `/get-all-imaging-orders-pdf/:id`, `/get-all-referral-orders-pdf/:id`, `/get-all-orders-pdf/:id` → `{pdfUrl}`). Any change to that order list invalidates the cached URL. Blocked in addendum mode: "During addendum you can't generate order PDFs."
- **Order PDFs dialog (`app-order-pdfs-dialog`, used where no preview panel exists, e.g. from service lists):** title **Order PDFs**; tabs **All Orders · Lab Order PDF · Imaging Order PDF · Referral Order PDF**; per tab an embedded PDF (fetched through `GET /reports/get-file?url=` as a blob), **Download**, regenerate and **Send Email** (confirm **Send Orders Email** — "Are you sure you want to send an email to <patient> (<email>) for these <lab orders>?" [Send Email] → `POST /reports/send-all-(lab|imaging|referral)-orders-email/:id` or `/send-all-orders-email/:id` → "Email queued for <address>"; no email → "No email address found for this patient. Please add an email before sending orders."). Empty tab text "No <lab orders> available for this Visit note." / "No PDF generated yet. Click Regenerate to generate the <Lab Orders> PDF."
- **Kit mapping:** `tabs` + **NEW `pdfViewer`**.

## Order result viewer and patient report approval (from status pills)

- **Result viewer:** pill *Report uploaded* / *Result received* → read-only `app-orderable-value-form` drawer (results of the orderable value; the section owning results/specimens documents the form).
- **Pending approval:** amber supplement pill → patient-report review dialog (patient-uploaded report waiting for the clinician; 96vw × 92vh); after closing, the plan reloads. Owned by the patient-report-review module.

## Related order dialogs reached from other modules (documented for completeness)

- **Select Order Type (`app-ordered-item-dialog`)** — opened from the visit's service dialog (add services from orders / link a service to an order), not from the note. Drawer with tabs **Lab · Imaging · Procedure · Vaccination**, "Additional Filters:" checkbox **Supported at our lab** ("Show only tests that can be performed at this facility.") and a date filter (today / yesterday / last week / last month / last year); orders grouped by appointment ("Dr. <provider>"); per order a status (Not Ready Yet · Ready · "Ready (But not supported by Our Lab)") and timing-of-action label; button **Ready All <Type> Orders** (tooltip "Make all pending <type> orders ready to be added or linked as services"); tooltips explain why an order can't be picked ("…isn't ready yet…", "…is already added for this encounter — no need to add again.", "…incompatible with current service"); empty "No <type> orders found for this patient." / "No <type> orders for this appointment"; picking checks service availability (`GET /service?filters={orderableId}` — error "No services are available for the selected <type> test "<name>". Please contact your administrator to add services for this <type> test."). Timing-of-action enum: Immediate · Within 1 Hour · Within 2-3 Hours · Same Day · Next Day · Within 3 Days · Within 1 Week · Within 2 Weeks · Within 1 Month · PRN (As Needed) · Scheduled · Deferred · Not Applicable.
- **Place test (`app-place-test-dialog`)** — part of specimen collection (specimens module): "Which specimen type?" (type chips) then "Which specimen?" (existing tube or **New specimen**; hint "The last sample was rejected. A new specimen is usually right."; disabled choices show a reason) [Cancel]. Specimen statuses AVAILABLE / UNAVAILABLE / UNSATISFACTORY / ENTERED_IN_ERROR; validation "Enter the collected time." / "Collected time cannot be in the future."

## Diagnosis grouping helpers used by the A&P (brief)

- **Select group (`app-select-group-dialog`)** — "Select a group for **<diagnosis>**" with group-number options (`app-group-segmented-control`), "+" adds the next number, **Cancel** / **OK**; required when >1 group ("Please select a group"). Used when moving a diagnosis to *Differential* (differential groups). Assessment-side; see Part B.
- **Generic search-select (`app-generic-search-select-dialog`)** — the catalog search dialog used for labs and procedures (see Labs) and other lookups; optional *billable* column (Yes/No/Unknown) for diagnosis searches.

## Plan instructions transcriber (`app-plan-instructions-transcriber`)

- **Route / entry:** editor tab **Plan Instructions** (state `SOAPNOTE_CONSULT_EDIT_SOA`), and the "Provider Instructions" left-panel tab of the NP step-1b screen (Part D).
- **Purpose:** capture the provider's own plan instructions by dictation; the AI uses them when generating the plan.
- **Layout:** for order-only notes a label "Additional Information (internal only)"; header **Transcription v2.0/v1.0**; **Mode** select — **Hybrid (AI + Provider)** (`DEFAULT`) / **Provider Only** (`PROVIDER_ONLY`) (`AI_ONLY` accepted from data, not offered); button **Update provider instructions from consult interview** (tooltip "Extract plan instructions the doctor stated in the consult interview"; disabled without a consult transcript) → AI `POST /soap-note/:id/update-soa-questions {consultDialog, includeProvidersInstructions: true, includeSO/A/Questions: false, llmModel}` (progress "Updating Provider Instructions...", ~24 s); toggle **Switch to v1.0 / Switch to v2.0** (disabled while the speech service or a teleconsult is active: "Cannot switch transcriber while AWS is connected or teleconsult session is active"); body = transcriber (`app-transcriber` / `app-transcriber-new`, mode `consult`, usage tag `soap-note-providers-instructions-transcription`; internals in Part D).
- **Data/autosave:** each transcribed line becomes a line of `soapNote.providersInstructions`; saved 600 ms after the last change (and on destroy) via `POST /soap-note/:id/save-dialog {providersInstructions}`; mode change updates `providerInstructionMode` on the note (saved by the shell).
- **Kit mapping:** **NEW `voiceDictation`** (Part D) + `field` (select) + button.

## Screenings in the note

Screenings are questionnaires administered during the visit (stored on the Subjective: `subjective.screenings[]`), surfaced in the editor header and managed from there.

- **Instruments (screening type → questionnaire → label):** Depression Screening → PHQ9 → **PHQ-9**; Anxiety Screening → GAD7 → **GAD-7**; Unhealthy Alcohol Use Screening → AUDITC → **AUDIT-C**; Health-Related Social Needs Screening → SDOH_HRSN → **HRSN**; Activities of Daily Living (ADL) Assessment → ADL → **Katz ADL**; Difficulty Walking or Climbing Stairs Assessment → WALKING_DIFFICULTY → **WG-WALK**; Physical Activity Screening → EXERCISE_DAYS → **PAVS**.
- **Header screening row (`app-soap-note-screening-header`):** one pill per screening score: label + total (or "–" when incomplete), colour band class green / yellow / orange / red-orange / red, tooltip "<label>: <total> — <band>" or "<label>: incomplete (N answered). Click to manage screenings."; button **+ Screenings** ("Add or manage screenings for this visit"). Pills are clickable unless read-only or "No Screenings Performed" is ticked. The header's screening count badge takes the worst completed band (grey when none).
- **Screenings to administer today (`app-screening-selection-dialog`, 460px):** hint "Checked screenings are administered for this visit. Unchecking one removes it."; checklist "<screening type> (<instrument>)" with an **Administered** badge; **Cancel** / **Continue** → confirm **Confirm screening changes** ("Administer: PHQ-9, GAD-7." / "Remove: … — captured answers and the administered date will be cleared. The screening itself stays on the note.") [Apply]. Administer = `POST /screening {screeningTypeId, subjectiveId, details, orderNo, administeredDateInt, administeredDatePrecision: DAY_MONTH_YEAR, status: PERFORMED}` (or update an existing one) + create an empty answer link; remove = delete the answers + `PATCH /screening/:id {administeredDateInt: null, …, status: null}`. Re-dating asks **Update administered date** — "This screening is currently dated <d1>. Administering it now will set the date to <d2> and mark it performed." [Set to today]. Blocked when "No Screenings Performed" is ticked: 'Uncheck "No Screenings Performed" before adding a screening.' Already-administered: "<PHQ-9> is already administered for this visit." **Auto-prompt:** for a NEW patient in START / PRECONSULT_INTERVIEW states with no screenings the dialog opens once automatically.
- **Screening form / viewer (`app-screening-form`, `app-screening-viewer-dialog`, `app-screening-form-interface`):** questionnaire answering UI per instrument (answers upserted per screening; scores computed into bands); viewer shows a read-only completed form ("Close"); master-list errors "Failed to load screenings. Please try again." etc. Details of each questionnaire belong to the PHR/screening module.
- **Link SDOH Screenings (`app-screening-link-dialog`):** from a Z-code problem row action ("Link SDOH screenings" / "Change linked SDOH screenings (n)"): table **ICD-10 List · Screening · Encounter Date · Provider · Results**, filter Linked/All ("Filter screenings"), paged; empty "No SDOH-coded screenings recorded for this patient." / "No linked screenings yet. Switch to All to select some."; `GET /screening/linkable-sdoh/:patientId`, `GET/PATCH /screening/:id/linked-problems`.
- **Decisions enum (shared):** ACCEPTED_TODAY · ACCEPTED_NEXT_VISIT · DECLINED · LATER_IN_FUTURE · UNDECIDED · WILL_TAKE_OUTSIDE · ALREADY_COMPLETED · NO_ACTION (preventive-care decisions; used by the PHR care-gap screens, not edited in the plan form).
- **Kit mapping:** pills → `status` (pill, tone by band); selection → `dialog` + `multiple`; questionnaire → **NEW `questionnaireForm`**.

## Care plans

- Care-plan goals (`PATCH /care-plan-goals/:id/soap-status`, `GET /care-plans/soap/:soapNoteId/history`) are not referenced by the SOAP-editor chunks; they belong to the PHR care-plan module (`CARE_PLAN_MANAGE`). *(from code: no usage in XCOYHEMC/OCRRVPYL)*

## Plan preview (document panel)

The right-hand preview (shell) renders the plan as a document *(from code, `plan-preview`)*: **Immediate Actions** · **Medications** (name, "(Not Synced)" / "(Archived)" markers, "Dose:", "Quantity:", "Dispense Quantity:", "Expected Supply:", "Refills:", "Category:", "Duration:", "Notes:", "Linked Diagnoses:", "External:") · **Lab Order** · **Imaging Order** · **Procedure Order** · **Referral Order** ("Details:") · **Recommended Vaccinations** · **Education** · **Follow Up** · **Additional Comments**; empty sections show "None". Clicking a plan field in the form scrolls/highlights the matching preview line (`scrollToPreviewField`).

## Plan — UX findings (summary for the redesign)

- **Two plan views that do not match:** the A&P combined view shows only orders (grouped by diagnosis) — Immediate Actions, Patient Education, Follow Up and Additional Comments exist **only** on the `Plan` sub-tab, so a provider working in A&P never sees them.
- **Header-button overload:** the medications list alone has up to 10 coloured pills (Verify, Export, Import, Import Current Meds, Review, Regenerate, E-Prescribe, Sync <e-Rx vendor>, Relink All, Link only unlinked) plus an add menu with 4 entries; three different "sync" concepts.
- **Readiness is a separate ceremony:** a lab must be "Readied" (mapped to an orderable in a second dialog) before collection; status pill "Not Ready Yet" is the only cue.
- **AI everywhere, inconsistent affordances:** safety checks run quietly after 5 s, linking and regeneration show blocking progress dialogs, verification opens a 1200px reconciliation dialog; there is no single "AI suggestions" inbox or undo history for the plan.
- **Immediate writes without undo:** Common Lab Orders adds/deletes on click (removal shown as an *error* toast); favourites apply immediately.
- **Hard-coded literal data** in Prescription Details header (MRN/age) — defect.
- **Dense disabled fields** on medication cards (e-Rx status, request status/intent, patient-reported) look editable but are not.

## Part D — AI, voice and the guided step flow of the visit-note editor — part overview

> Part D of the `soap-editor` group. **Code-only** analysis (no browser). Every fact below is *(from code)* unless marked
> otherwise. Source chunks: `chunk-XCOYHEMC.js` (editor shell, steps, AI orchestration), `chunk-NIDJVJJF.js`
> (transcribers), `chunk-OCRRVPYL.js` (draft banner/toggles, plan-instructions transcriber, decision toasts,
> multi-LLM complexity dialog), `chunk-NPXJ4QQN.js` (narration preview, citations), `chunk-57L4X5VD.js` (AI settings
> store), `chunk-N2KVS4SF.js` (visit-note API service), `chunk-4I5S6WKB.js` / `chunk-ZVTJHXPG.js` (AI progress modal),
> `chunk-7TSVLLDT.js` (state helper). Third-party vendors are named generically.

The visit-note editor is a **state-driven, AI-first wizard**. The note's `soapNoteState` (12 states) decides which
"step" component fills the body; a header progress nav and **Back / Next** buttons move between steps, and almost
every forward move runs an AI generation behind a full-screen progress modal. Voice is the primary input: a
**transcriber** captures the clinician–patient conversation (microphone or a telehealth call's audio), streams it to
a speech-to-text backend over a websocket, and emits the running dialog (one line per utterance) to the step; the
step pushes the dialog to the AI on every change (pre-consult form filling, suggested questions, suggested exams,
differential diagnosis), optionally automatically ("Auto Questions" / "Auto Assessment").

AI output is never silently final: (1) differential/problem-list placements are governed by a **decision log**
(provider decisions the AI must respect on every refresh, each revertible); (2) generated plan content can arrive as
an **AI draft** that the provider ticks/unticks item-by-item and then saves, finalizes or discards; (3) diagnosis
codes are **auto-verified** against the ICD-10 catalog before progressing; (4) a disclaimer must be accepted each time
the plan is generated from the editable note (not on the one-shot "Generate plan" path from the interview).

Roles: the **Medical Assistant / nurse** (`NURSE_RN`) works the *pre-consult* steps (interview → editable intake);
the **Healthcare Provider** (`HEALTHCARE_PROVIDER`, the note's `doctor`) works the *consult* steps (interview →
multi-LLM assessment → S/O/A&P editing → plan finalize → complete). Anyone who is not the note's provider gets a
read-only view once the note leaves pre-consult (see "Step resolution on open"). Approval/sign/addendum belong to
the `visit-note-workflow` section.

## Visit-note states, note kinds and step resolution

- **States** (enum, with display labels): `SOAPNOTE_START` "Start" · `SOAPNOTE_PRECONSULT_INTERVIEW` "Pre-Consult
  (Interview)" · `SOAPNOTE_PRECONSULT_EDIT` "Pre-Consult (Editable)" · `SOAPNOTE_PRECONSULT_COMPLETE` "Pre-Consult
  (Complete)" · `SOAPNOTE_CONSULT_INTERVIEW` "Visit Note (Interview)" · `SOAPNOTE_CONSULT_MULTI_LLM_ASSESSMENT` "Visit
  Note (Multi-LLM Assessment)" · `SOAPNOTE_CONSULT_EDIT_SOA` "Visit Note (Editable)" · `SOAPNOTE_CONSULT_EDIT_SOAP`
  "Visit Note (Generation)" · `SOAPNOTE_CONSULT_PLAN_FINALIZED` "Visit Note (Plan Finalized)" ·
  `SOAPNOTE_CONSULT_COMPLETE` "Completed" · `SOAPNOTE_CLOSED` "Closed" · `SOAPNOTE_CANCELLED` "Cancelled". The order of
  the enum is the progression order (used for "is the DB state already past this?" checks).
- **Note kinds** (`soapNoteType`): `STANDARD` (visit note), `ORDER_ONLY` (order note, no S/O/A), `CLINICAL`.
  **Visit sub-type** (`consultSubType`): `SICK_VISIT` (default) or `WELL_VISIT` (preventive). **Flow version**
  `flowVersion: "V3"` on a non-order note = "plan-finalize flow" (adds the `PLAN_FINALIZED` stop before completion).
- **Helper predicates** used everywhere: terminal = `CONSULT_COMPLETE | CLOSED`; pre-consult form states =
  `PRECONSULT_INTERVIEW | PRECONSULT_EDIT`; plan edit = `EDIT_SOAP | PLAN_FINALIZED`; preview-tab states = `EDIT_SOAP,
  PLAN_FINALIZED, EDIT_SOA, PRECONSULT_EDIT`; "immersive" (left nav hidden) = any state except none/terminal/cancelled;
  screenings may be prompted only in `START | PRECONSULT_INTERVIEW`.
- **Form tabs per state** (used by the S/O/A&P editor): pre-consult form states → `Subjective, Objective` (active
  Subjective); `EDIT_SOA` → `Subjective, Objective, Assessment & Plan, Plan Instructions` (active A&P); plan edit →
  order-only: `Plan` only; otherwise `Subjective, Objective, Assessment & Plan, Info, Investigate` (active A&P); any
  other state → the same five (active Subjective).
- **Query parameters of the editor URL**: `section=<SoapNoteState>` (which step to open; default
  `SOAPNOTE_PRECONSULT_INTERVIEW`), `openedInCancelledState=true`, `readonlyMode=true`, `fromApprovalTable=true`,
  `openAddendum=true`, `openAddendumHistory=true`. Every time the query changes the LLM model is **reset to
  "Intermediate 2"** (the choice is not remembered).
- **Note id**: read from a navigation service (set by the list that opened it) and then cleared; when absent the page
  shows an info card "To get started, please select a patient consultation from the menu." + spinner "Redirecting to
  the menu..." and returns to the last visited page (or `/dashboard/service-instances`) after 1 s.

### Step resolution on open (`resolveDbState`)
Inputs: DB `soapNoteState`, the `section` query, cancelled flag, read-only flag, current user.
1. Opened in cancelled state → `EDIT_SOAP`.
2. The current user holds the note's active addendum → `EDIT_SOAP`, closed=true, editable, all AI generation off.
3. **Read-only** (→ shown at `CLOSED`, `PLAN_FINALIZED` or `CONSULT_COMPLETE`, all generation and manual edit off) when
   any of: read-only query/role (auditor), note is `CLOSED`, or the note has a provider who is **not** the current user
   (and the user has no super-admin SOAP bypass and is not an order-note editor with `EDIT_ORDER_ONLY_NOTE`) while the
   note is past pre-consult and not START; or the note is complete and the user is not its provider.
4. Order-only note completed, `section=EDIT_SOAP`, user is provider/editor → `EDIT_SOAP`. Order-only **re-issue** →
   always `EDIT_SOAP` (its interview is skipped; Back to the transcript is blocked).
5. DB `PRECONSULT_COMPLETE | PRECONSULT_EDIT` and no `section` → `PRECONSULT_EDIT` (MA continues editing intake).
6. DB `START` and no `section` → `PRECONSULT_INTERVIEW`.
7. DB in any pre-consult state **with** a `section` (e.g. the provider pressed "Consult") → `CONSULT_INTERVIEW`.
8. DB `EDIT_SOA` → `CONSULT_INTERVIEW` (the interview is re-entered).
9. Otherwise the DB state.

UX consequence: a non-owner (e.g. the MA, or another provider) opening a note that is still mid-consult is dropped
into the **completed-note view** (`CONSULT_COMPLETE` → NP step 4 PDFs) rather than a read-only view of the step the
provider is actually on — there is no "provider is working on this" indicator other than the AI-draft banner.

### Which step component shows (step host)
| Condition | Component |
|---|---|
| `PRECONSULT_INTERVIEW` and visit note | RN step 1 |
| `CONSULT_INTERVIEW` and order-only note | Order-only step 1 |
| `PRECONSULT_EDIT` | RN step 2 |
| `CONSULT_INTERVIEW` and visit note | NP step 1 |
| `CONSULT_MULTI_LLM_ASSESSMENT` | NP step 1b |
| `EDIT_SOA`, `EDIT_SOAP`, `PLAN_FINALIZED`, or addendum mode | NP step 2 |
| `CONSULT_COMPLETE` or `CLOSED`, not addendum | NP step 4 |
| loading / no note id | "Loading Visit note..." |
`START` and `PRECONSULT_COMPLETE` have no body of their own (they are re-mapped on open). The step host locks its
own scrolling in the consult interview and the multi-LLM step (panels scroll internally) and sizes itself to the
viewport (CSS variables recomputed on resize).

## Step navigation (Next / Back) and the generation pipeline

- **Where**: Back/Next live in the header/progress nav (shell part). Next is **disabled** (with tooltip) while:
  the pre-consult AI call runs ("Preconsult LLM call in progress"); the consult assessment call runs ("Assessment
  call in progress"); the order-only plan call runs ("Plan generation in progress"); ICD-10 billable checks run in
  plan/pre-consult edit ("Checking ICD-10 codes..."); diagnosis verification runs ("Verifying diagnoses against the
  ICD-10 catalog…"); or any field write is still saving (pending-writes tooltip). Navigation is locked entirely when
  the note is read-only and its DB state is `PLAN_FINALIZED`.
- **Before any move**: the transcription guard asks "Transcription in progress — Recording is still running for this
  visit note. Stop the transcription to continue to the next step, or cancel to stay on this step." [**Stop &
  Continue**] [Cancel] (stops every active transcriber, waits ≤5 s polling every 100 ms); then it waits for the
  current step's in-flight AI call to settle.
- **Required-pair validation**: outside the interview/multi-LLM steps, Next first validates "pair-required" fields
  (shared with the addendum manager) — message title "Cannot proceed to next step".

| From state | Next does | Resulting state |
|---|---|---|
| `PRECONSULT_INTERVIEW` | plain advance (enum order) | `PRECONSULT_EDIT` |
| `PRECONSULT_EDIT` | "Finalize Pre-Consultation — Are you sure you want to finalize the pre-consultation?" [No]/[Yes] → runs pre-consult finalize generations (see below) under "Finalizing preconsult..." (no cancel) | `PRECONSULT_COMPLETE` (saved via `PATCH /soap-note/:id/visit-workflow-state {workflowState}`); the editor then **returns to the last visited page** (the MA is done); if the save fails nothing changes |
| `CONSULT_INTERVIEW`, order-only | — | `EDIT_SOAP` |
| `CONSULT_INTERVIEW`, visit, provider may generate S/O | diagnosis-verification gate → **Multi-LLM option dialog** (below) | `MULTI_LLM_ASSESSMENT` or `EDIT_SOAP` (or kept plan state) |
| `CONSULT_INTERVIEW`, cannot generate | — | `EDIT_SOAP` |
| `MULTI_LLM_ASSESSMENT` | verification gate → single-LLM path: no option dialog unless content would be overwritten (then the dialog without "Start with assessment"); validates action plans (no assessment-for-plan dialog); S/O + plan generation | `EDIT_SOAP` (or kept plan state) |
| `EDIT_SOA` | if may generate plan → plan generation, else advance *(the client never moves a note into `EDIT_SOA` and a DB note in this state reopens in the interview — effectively a legacy step; whether the server still sets it during generation is unknown)* | `EDIT_SOAP` |
| `EDIT_SOAP`, V3 flow and not yet terminal | **Finalize Plan** flow | `PLAN_FINALIZED` |
| `EDIT_SOAP` (other) / `PLAN_FINALIZED` | **Finalize SOAP note** flow → finalize dialog (workflow section) | `CONSULT_COMPLETE` |
| `CONSULT_COMPLETE` | navigate back to the last visited page | — |

A double-click guard ignores Next while an advance is running. Reaching `CONSULT_COMPLETE` also refreshes the
appointment/workflow status and (visit notes, not read-only, not in AI draft) starts the export-to-master-lists flow.

Back: `CLOSED`/`CONSULT_COMPLETE` → `EDIT_SOAP`; `EDIT_SOA` → `MULTI_LLM_ASSESSMENT` if multi-LLM results exist,
else `CONSULT_INTERVIEW`; `MULTI_LLM_ASSESSMENT` → `CONSULT_INTERVIEW`; `PLAN_FINALIZED`/`EDIT_SOAP` → multi-LLM or
interview (order-only → interview; blocked for order-only re-issues); otherwise previous enum value. Going back from
a DB-`PLAN_FINALIZED` note rewrites the DB state (forced) to the earlier step; a later "keep existing plan" restores
`PLAN_FINALIZED`.

**DB state writes are monotonic**: `PATCH /soap-note/:id/visit-workflow-state` is only sent if the target state is
≥ the DB state (unless forced); read-only mode shows "State changes are disabled in readonly mode.".

### Multi-LLM option dialog (Next from the consult interview)
- Title "Generate plan / Thorough Assessment" (or "Regenerate plan / Thorough Assessment" when content exists).
  Content items (cards): **Generate plan** — "Finalize your assessment and go to your visit note with the plan in
  draft." · **Assessment first** — "AI does a thorough analysis for your assessment, then you continue to the plan.
  Takes two steps." When the note already has a plan: **Regenerate plan** — "Replace the current plan with a new AI
  draft from your assessment and instructions." · (Assessment first) · **Keep existing plan** — "Leave the current plan
  as it is and continue without regenerating.". Buttons: confirm "Generate Plan"/"Regenerate Plan", third "Keep
  Existing Plan" (only when content exists), cancel "Start with assessment". Icon psychology (blue) or warning (red
  tint) when overwriting. Well visits skip the multi-LLM option (the dialog only appears if overwriting).
- **Generate** → single-LLM path: the **assessment-for-plan dialog** (94 vw × 88 vh, cannot close by backdrop; header
  "Select action plans for generating the plan" — "The plan is generated from these diagnoses and their actions, plus
  any instructions you add. Both tabs edit the visit note directly — the same content as the Assessment and Plan
  Instructions tabs."; tabs Assessment | Plan Instructions; Edit All / View All; [Cancel] [**Generate Plan**]; body
  documented by Part B) must return true — Generate Plan first runs the *unassigned action plan* validation; then S/O + plan
  generation (`POST /soap-note/:id/update-soa-questions/stream` with `{preConsultDialog, consultDialog,
  suggestedQuestions, includeSO:true, includeA:false, includeQuestions:false, includePlan:true, llmModel,
  isReasoning}`), modal "Generating Plan..." → `EDIT_SOAP`. If the response carries `diagnosisSearchResults`, a code
  selection dialog opens 0.5 s later (Part B).
- **Start with assessment** → **Multi-LLM Configuration** dialog: text "Customize Multi-LLM generation options. Turn
  off configurations for a faster layout, or enable them for more comprehensive analysis."; one switch
  **Comprehensive Analysis** — "Include detailed clinical reasoning and supporting findings (positive/negative) for
  each diagnosis." (default on); [Cancel] [**Confirm and Run**]. Runs `POST /soap-note/:id/multi-differential-diagnosis/stream`
  `{dialog, llmModel, isReasoning, includeFindingsForDiagnosis}` under "Generating Multi-LLM Assessment..." (est.
  80 s) → `MULTI_LLM_ASSESSMENT` with per-model results. Cancel returns to the interview.
- **Keep existing** → `PLAN_FINALIZED` (V3 flow & plan was finalized) or `EDIT_SOAP`.

### Plan generation (`EDIT_SOA` → `EDIT_SOAP`, and "generate plan" elsewhere)
1. Validation "unassigned action plans": no assessment → error "No ICD-10 Codes Added — Please add an ICD-10 code to
   generate plan"; any To-Be-Decided problem → "To Be Decided Items Not Resolved — N problem(s) are still marked To Be
   Decided and must be resolved before the plan can be generated. … In the To Be Decided section, use Move To on each
   one to file it on the Problem List or the Differential, or delete it."; all items without action → "No Action
   Plans selected for Diagnoses — Please select an action plan for a diagnosis or a patient problem to generate
   plan"; some without action → dialog "Unassigned Action Plans Found — N diagnosis/problem/z code item(s) have no
   action plan selected. Do you want to remove these before generating the plan?" [**Continue Without Deleting**]
   [**Delete and Continue**] (deletes them via the diagnosis bulk delete; on failure "Delete Failed — Could not delete
   one or more diagnosis items. Please try again.").
2. If the DB state is already ≥ `EDIT_SOAP`: "Overwrite Existing Content — The Visit note has already progressed
   beyond this stage. Do you want to regenerate the Plan section? This will overwrite existing data." [Regenerate]
   [Don't regenerate]; when no plan item is linked to a diagnosis the message becomes "…some plan items are not yet
   linked to a diagnosis. Choose how to proceed." with a third button **Relink diagnoses to existing plan** (runs
   `POST /soap-note/:id/prepare-diagnoses-to-orders {llmModel, relinkAll}` under "Plan linking in progress...").
3. **Disclaimer and Terms of Use** dialog (700 px) — AI-assisted content is informational, must be reviewed by a
   licensed professional, provider assumes no liability… [**I Accept**] [Decline]. Shown **every time** this path runs (the interview "Generate plan" path, which generates S/O
   and plan in one call, does not show it).
4. `POST /soap-note/:id/generate-plan/stream {llmModel, providersInstructions?, providerInstructionMode:
   "DEFAULT"|"PROVIDER_ONLY"|"AI_ONLY"}` under "Generating Plan..." with info cards (Patient Education, Patient Consult
   Summary — 3 s each). After success: a warning toast lists orders not linked to diagnoses; the generated medication
   list is captured as the baseline for the medication-safety check.

### Finalize Plan (V3 flow, `EDIT_SOAP` → `PLAN_FINALIZED`)
Gates, in order (each blocks with its own message): pending writes must settle ("Changes are still saving — Cannot
finalize the plan yet — some changes are still being saved. Please wait a moment and try again."); no To-Be-Decided
problems; **medication safety** (any non-unticked medication with safety ERROR → "Unsafe Medications Detected —
Cannot finalize Visit note. Please review and address unsafe medications first"; meds edited manually since the last
check → "Medication safety check pending — … Please Check Medications Safety first"; WARNING → "Warning Medications
Detected …"); **billable codes** (every diagnosis/differential/problem/z-code needs a catalog link and a billable
ICD-10, else the ICD-10 validation dialog lists "Is Not Billable" and "Invalid ICD-10 Code (result not found)" items);
unlinked orders (visit notes only) offered for linking. Then "**Finalize Plan?**" confirmation (480 px, icon
task_alt): items "Your MA and patient will be able to see the plan." plus, when an AI draft is pending, "All AI
suggestions will be saved." or "N unchecked AI suggestion(s) will be permanently removed." (warning); footer "You can
still edit the plan, but you'll need to tell them about any changes. The rest of your note stays open and is
finalized separately."; [**Finalize Plan**] [Cancel / Keep reviewing]. If a draft is pending it is applied first
(error "Could not save the AI draft — The plan was not finalized. Please try again."). A signature of the gated
content is remembered so that finalizing the whole note right after does not re-run the same gates.

### Finalize SOAP note (`EDIT_SOAP`/`PLAN_FINALIZED` → `CONSULT_COMPLETE`)
Same gates (skipped when the plan was just finalized and unchanged) + pair-required validation ("Cannot finalize
Visit note"/"Order Note") → the finalize dialog of the workflow section; on completion the master-list export flow
starts automatically for visit notes (AI suggests which items to export; see "Export to master lists").
The header action label reads "Finalize", "Finalize Order Note", "Finalize Plan" or "Finalize SOAP Note" depending on
note kind and flow.

### Pre-consult finalize generations
On confirming "Finalize Pre-Consultation" with any dialog text, the app fires in parallel (errors swallowed):
suggested questions (`POST /soap-note/:id/get-questions` with `afterPreconsult:true`, `questionMode` minimal|reasoned),
suggested physical exams (`isPhysicalExam:true`), the assessment (`update-soa-questions` with `includeA:true,
includeSO:false, isReasoning, includeFindingsForDiagnosis, includeScreening`), and — sick visits only — the preventive
("well during sick") question and exam sets. So the provider opens the consult with questions, exams and a
differential already prepared.

### Retry dialog (all generations)
On failure the progress modal closes and a confirm opens: title per kind ("Subjective and Objective Generation",
"Plan Generation", "Citation Generation", "Diagnosis Matching", "Detail Citation Generation", "Medication
Regeneration", "Multi-LLM Assessment Generation"); message = server error + " Would you like to retry?" or the
default ("Couldn't generate plan. Would you like to retry?" …); [Retry] [Cancel]. Retries loop until cancelled.

### Model-switch mid-interview
Changing the LLM model in the settings drawer: choosing **Fusion** during the consult interview is refused with a
top toast "Fusion Mode is only for SO Generation. Using Intermediate LLM Model for Assessment" (6 s) and the model is
set to Intermediate 1. Otherwise "Process Previous Calls — Do you want to process previous calls with the new LLM
model? This will regenerate all AI responses." [Yes, Process] [No]; Yes re-sends the pre-consult dialog (RN step 1)
or the consult dialog (NP step 1) to the AI.

- **Kit mapping**: progress nav → `steps`; option/overwrite/confirm dialogs → `dialog` (variant "choice dialog" with
  2–3 actions and content cards → **NEW: choiceDialog**); disclaimer → `dialog`.
- **UX notes**: the forward button silently runs long AI jobs with very different meanings per state (generate S/O,
  generate plan, finalize); the disclaimer is re-accepted on every plan generation from the editable note; the
  "Thorough Assessment" path
  doubles the steps; Back can rewrite the DB state; many gate messages are long multi-paragraph alerts rather than
  inline fixes.

## AI progress modal (`app-progress-bar` via the AI-progress runner)

- **Purpose**: one blocking modal for every AI job (520 px, cannot be dismissed by backdrop).
- **Shows**: AI icon, title = loading text ("Generating Subjective & Objective...", "Generating Plan...", "Generating
  Multi-LLM Assessment...", "Finalizing preconsult...", "Updating Provider Instructions...", "Generating
  Citations...", "Generating Detail Citations...", "Regenerating Safe Medications...", "Generating Alternative
  Medications...", "Plan linking in progress...", "Relinking all orders...", "AI reviewing master list exports...",
  "Running Multi LLM Analysis..."), a **simulated** progress bar (time-based against an estimate, capped at 90 % until
  the response), a seconds-left countdown, and a **rotating status line** from a canned list per job type (e.g. S/O:
  "Analyzing Chief Complaint...", "Evaluating Review of Systems...", … ; plan: "Evaluating Lab Order requirements...";
  citations: "Searching <literature database>...", "Checking author credentials..."; diagnosis matching: "Checking insurance
  coverage..."; verification: "Querying <model> for best match..." for four models). Optional **info cards** (e.g.
  Patient Education / Patient Consult Summary text, markdown bold/italic, bullets) shown in an enhanced wider layout
  and cycled; on completion "Completed Successfully", 100 %, closes after 0.5 s (3 s when cards are shown).
- **Cancel**: [Cancel] aborts the request and runs the step's cancel path; once the server reports the LLM finished
  (`phase: "llm-done"` in the stream) Cancel is disabled with tooltip "AI response received. Saving results cannot be
  cancelled."
- **Estimates** (ms): S/O — Basic/Fast 12 000, Advanced/Advanced 2 70 000, Advanced 3 75 000, Fusion 90 000, others
  24 000; Plan — 16 000 / 80 000 / 85 000 / 100 000 / 32 000; medications — Basic/Fast 12 000, Intermediate 1 24 000,
  Advanced/2 70 000, Advanced 3 75 000, Fusion 90 000; multi-LLM 80 000; citations 20 000; detail citations 60 000;
  plan linking 20 000; master export 12 000; multi-LLM complexity 360 000; default 8 000.
- **Streaming protocol**: generation calls with `stream=true` POST to `<path>/stream` with `Accept: text/event-stream`
  (headers: bearer token, `x-clinic-id`, `X-Timezone`); events `data: {phase:"llm-done"}` (disables cancel),
  `{phase:"complete", payload}` (result), `{phase:"error", message}`. Non-stream calls are plain POSTs.
- **Kit mapping**: `dialog` + `meter` (bar) → **NEW: aiJobProgress** (blocking job modal with honest progress,
  cancel-until-commit, optional "while you wait" cards).
- **UX notes**: the progress and status lines are fabricated (time-based, the status text claims work like "Searching
  <literature database>" or "Checking insurance coverage" regardless of what the server does) — misleading for clinicians; the modal
  blocks the whole editor for up to minutes; the redesign should show real phases (queued → model running → saving)
  and let the user keep reading the note.

## AI settings drawer ("Settings") and its host

- **Entry**: header gear button (shown when `showLlmSelection`: the user can edit manually and the state is not plan
  edit or completed) → right-hand slide-in drawer (min(420 px, 92 vw)); closes on overlay click or the ✕ ("Close
  settings"). `role=dialog aria-modal=true`, labelled by the title.
- **Layout**: header (gear icon, "Settings") → section **AI Behavior** → optional box **Visit note (SOAP)**.

| Setting | Control | Shown when | Default | Persistence | Effect |
|---|---|---|---|---|---|
| LLM Model — "Select the AI model for generation" | select: Fast, Basic, Intermediate 1, Intermediate 2, Intermediate 3, Advanced, Advanced 2, Advanced 3 (+ **Fusion** in interview states) | AI-settings button visible | Intermediate 2 | in memory; reset to Intermediate 2 on every section change | model for every generation; change triggers "Process Previous Calls" |
| Reasoning — "Show AI reasoning steps" | switch | interview AI controls (consult interview, non-order note) | off | in memory (app session) | `isReasoning` on assessments; question mode "reasoned" vs "minimal" |
| Auto Questions — "Automatically suggest questions" | checkbox | same | off (environment default) | in memory | re-generate questions+exams on every dialog change; turning it on immediately reprocesses the dialog |
| Auto Assessment — "Auto-update differential diagnosis" | checkbox | same | off (environment default) | in memory | re-run the assessment on every dialog change; turning on reprocesses |
| Auto Verification — "Check diagnosis codes against the ICD-10 database" | checkbox | same, and verification not disabled by environment | on | in memory | 5 s after each successful assessment, verify every diagnosis not yet catalog-linked / verified this session (a new assessment cancels the run); on-demand via the ring |
| HPI layout — "Multiple fields = Multiple HPI fields. Single field = one HPI Details narrative." | HPI mode switch | visit note, sick visit, not pre-consult | per note (`hpiMode`) | saved on the note (AI transforms text `POST /soap-note/:id/hpi-mode-transform {direction, llmModel}`) | see Part A |
| Include screening — "Generate preventive screenings on sick visits" | switch | visit note, sick visit, not pre-consult | on (`includeScreening` of the note) | saved on the note | off: saved, then the note is reloaded *(inferred: screening z-codes dropped server-side)*; on: generate screening z-codes (`update-soa-questions` with `zCodesOnly:true, includeScreening:true`) — error toast "Failed to generate screening Z-codes." |
Box description text varies: "Settings for this visit note — HPI layout and preventive screening." / "— HPI layout." /
"— preventive screening.". All controls disabled when the user cannot manually edit; the HPI/screening toggles also
while saving or while an interview AI call runs.
- **Other hidden settings in the same store** (no UI here): includeFindingsForDiagnosis (off), editable-for-consult /
  -preconsult flags, evaluation data in JSON (on) / evaluation source "evidence site" (off), use new transcriber (on),
  debounce 3 000 ms, LLM quota fallback enabled with fallback order Intermediate 1 → 2 → 3 → Advanced.
- **Kit mapping**: `dialog` (side sheet) + `field` (select, switch, checkbox) → **NEW: llmPicker** (model tier select
  with cost/latency hints).
- **UX notes**: settings silently reset (model resets per section; toggles reset per app session); "Reasoning" means
  different things in different steps; no explanation of the model tiers; no indication of which model produced the
  current content.

## RN step 1 — Pre-consult interview (`app-rn-step1`)

- **Route / entry:** `/dashboard/visit-note` when the resolved state is `SOAPNOTE_PRECONSULT_INTERVIEW` and the
  note is a visit note (a START note opens here by default). Typical path: MA opens the note from the Services list.
- **Roles:** MA (`NURSE_RN`) is the intended user; read-only (`!canManualEdit`) disables the transcriber input and the
  form. No provider-specific permission is needed for pre-consult (the read-only rule exempts pre-consult states).
- **Purpose:** capture the intake conversation (vitals, allergies, meds, history…) by voice and let the AI fill the
  pre-consult form (subjective + vitals) live.
- **Layout (left→right):** **Transcriber panel** (default 70 % width, light-blue background): heading "Transcriber v2.0"
  / "v1.0" + a switch button "Switch to v1.0" / "Switch to v2.0" (tooltip "Switch between old and new transcriber";
  disabled with "Cannot switch transcriber while <speech vendor> is connected or teleconsult session is active" — the
  original text names the speech vendor) → the transcriber (v1 or v2, mode `preconsult`, usage operation
  `soap-note-preconsult-transcription`). **Drag divider** (`resizable-divider`, 20–80 %). **Preview panel** (30 %): a
  sticky status dot (idle/loading/success/error, title "Idle" / "Processing LLM call..." / "LLM call completed
  successfully" / "LLM call failed") over the live **note preview** (`soap-note-preview` in pre-consult mode, screening
  instruments shown). Clicking a field in the preview opens the **form panel** (60 % width, mint background) with a red
  "×" close button and the S/O form editor (`app-soap-note-form-interface`, tabs `Subjective`, `Objective`, plus one tab
  per administered screening instrument) scrolled to and highlighting that field; while the form panel is open the
  transcriber collapses to 0 width.
- **Data flow:** each transcriber emission `{isComplete, dialog: string[]}` → interview timer activity → the joined
  dialog is sent to `PATCH /soap-note/:id/pre-consult {dialog, llmModel}`; the response is the whole updated note
  (AI-filled subjective/objective). Calls are **serialized**: while one is in flight the latest dialog is queued and
  replayed when it finishes (only the newest pending dialog survives). If the AI turns off a "No known …" flag because
  it found entries, a warning toast says "<Section> was turned off: entries were detected and added to the record."
  (sections from the "no known" flag list, e.g. allergies, medications, histories).
- **Screening intake:** on open the step may auto-prompt the screening-selection dialog (Part C) — if importable intake
  screenings exist and another dialog is open (e.g. master-list import), the prompt is deferred until all dialogs
  close plus 4 s. "Administer screening" attaches an answer link and opens that instrument's tab.
- **States:** saved dialog loads into the transcriber on open (`soapNote.preConsultDialog`, split by newline); status
  dot as above; LLM-call failures only log to console (no user message).
- **API:** `PATCH /soap-note/:id/pre-consult {dialog, llmModel}`; transcription backend (see Transcribers).
- **UX notes:** every utterance triggers a full-note AI rewrite — the form visibly changes under the user; no diff or
  undo of AI changes in pre-consult; status is a tiny dot; two transcriber versions with a manual switch.
- **Kit mapping:** split layout → **NEW: resizableSplitPane**; transcriber → **NEW: voiceDictation**; preview →
  **NEW: documentPreview** (clickable fields); form panel → `tabs` + `field`; status dot → `status` (dot).

## RN step 2 — Pre-consult (editable) (`app-rn-step2`)

- **Entry:** state `SOAPNOTE_PRECONSULT_EDIT` (DB `PRECONSULT_EDIT`/`PRECONSULT_COMPLETE` opened without `section`).
- **Purpose/Layout:** a full-width S/O form editor (`app-soap-note-form-layout` in `PRECONSULT_EDIT`, screening
  instruments shown; tabs Subjective / Objective — fields per Part A). Re-mounted whenever the note id changes.
  "Administer screening" attaches the answer link.
- **Next:** "Finalize Pre-Consultation" (see pipeline) → `PRECONSULT_COMPLETE`, with background generation of the
  provider's questions, exams and assessment.

## NP step 1 — Consult interview (`app-np-step1`)

- **Route / entry:** state `SOAPNOTE_CONSULT_INTERVIEW`, visit note (provider pressed Consult → `section` query, or
  DB state `EDIT_SOA`).
- **Roles:** HP (note's provider). `readOnlyMode = !canManualEdit` disables refresh buttons, placements and transcript
  input. Placement actions additionally need a saved note id.
- **Purpose:** live AI co-pilot during the consult: while the conversation is transcribed the AI proposes **questions
  to ask**, **physical exam items**, a grouped **differential diagnosis** (with likelihood and risk), a **problem list**
  and a **to-be-decided** list; the provider curates them with placement decisions; a confidence gauge shows how
  complete the encounter is.
- **Layout (top→bottom):**
  1. **To-be-decided bar** (see below) with the TBD decision chip inside, and the global decisions bar.
  2. **Grid, top row** (default 58 % height, rows resizable 35–65 %): **Questions** panel (icon auto_awesome) | column
     divider ("Resize questions and differential panels", 35–65 %) | **Differential** panel (icon medical_services).
  3. Row divider ("Resize top and bottom panel rows").
  4. **Grid, bottom row**: **Physical exam** panel (icon monitor_heart) | divider ("Resize physical exam and problem list
     panels") | **Problem list** panel (icon fact_check).
  5. Floating: decisions FAB (global decision log, popup above), decision undo stack (toasts), interview transcriber
     panel (assessment confidence card bottom-left + transcriber dock bottom + transcript drawer), interview timer
     (corner badge "Interview timer"), diagnosis hover card.
  Alternative layout when the editor's preview toggle is on: left "Visit Note Preview" (live preview in EDIT_SOA mode),
  right column with the differential (read-only) above the questions list.
- **Questions panel:** header "Questions"; on sick visits a segmented **Visit mode** toggle "Sick Visit Questions" /
  "Preventive Questions" (`aria-label` "Visit mode"); a **Refresh questions** icon button (only when Auto Questions is
  off; disabled while questions or exams are loading or read-only); a status dot per set. Body: the ask-questions list
  (Part A documents its rows: state NEW/ASKED/DELETED_BY_USER/DELETED_BY_AI, recommendation level, "Why this
  question", "Permanently delete", "Click when asked"). Row-state changes are persisted
  `PATCH /soap-note/:id/suggested-questions/:questionId {state}` (NEW is sent as `ACTIVE`); deleted texts are remembered
  so regenerations do not bring them back. Questions are loaded on open from `GET /soap-note/:id/suggested-questions`
  and split into sick/preventive × question/exam sets (well visits drop sick items).
- **Differential panel:** header "Differential (n)" on sick mode or "Preventive (n)" (z-codes) on well mode; a
  compact Visit-mode toggle ("Sick Visit" / "Preventive"); **verification progress ring** (unverified count / total,
  click = verify now; disabled while the assessment runs: "Assessment call in progress - codes can be checked once it
  finishes"); the DIFFERENTIAL decision chip; **Add differential group** (icon playlist_add; tooltip "Add a differential
  group: name the presenting problem and describe it. The assistant will always emit it and fill it from the
  dialog."; opens the group dialog 520 px with name + details, details required — Part B); **Refresh assessment** (only
  when Auto Assessment is off); status dot; column headings "LIKELIHOOD" / "RISK"; body = grouped differential rows
  (Part B: app-differential-diagnosis) with per-row placement menu, group edit/keep/dismiss/release, count hover.
- **Physical exam panel:** header "Physical exam"; Visit-mode toggle "Sick Visit Exams" / "Preventive Exams"; status
  dots; body = suggested exam items (ask-questions in physical-exam mode). Exam items are tagged with one of 16 body
  systems: General, Skin, Head, Eyes, Ears, Nose, Throat, Neck, Cardiovascular, Respiratory, Breasts, Abdomen,
  Genital/Rectal, Extremities, Neurological, Psychiatric; questions carry topic tags (History Taking, Medication &
  Allergy Review, Women's Health, Pediatric & Developmental, Chronic Disease Monitoring, Post-Procedure / Post-Discharge
  Follow-up, Red Flag Identification, Screenings & Investigations, Preventative Care, Safety & Safeguarding) and an
  optional "Billable Specificity" tag (questions asked to make a code billable).
- **Problem list panel:** header "Problem list (n)"; **Add to Problem List** (icon add; tooltip "Add an established
  condition to the Problem List from the diagnosis catalog. The assistant keeps it there."; opens the diagnosis
  catalog picker titled "Add to Problem List"); **Import from master problem list** (icon download; tooltip "Import from
  the patient's master problem list. Each imported problem is a decision the assistant keeps."; only when the
  assessment exists and the import service allows it); the PAST decision chip; rows = compact diagnosis items with
  verification badge and placement menu ("Move to Differential (from Problem list)" — hidden on well visits —, "Remove
  from Problem list"); empty text "No problems on record for this visit.".
- **Placement locking:** while either assessment call runs every placement control is disabled with "Assessment call in
  progress - decisions are available once it finishes".
- **Removal confirmations:** "Remove diagnosis — Remove "<name>" from <list>? The assistant will not bring it back on
  any list for this visit. You can undo this from the Decision log." [Remove] [Keep]; "Remove differential group —
  Remove "<group>" (<first 3 members>, +N more)? The assistant will not bring these diagnoses back for this visit. You
  can undo this from the Decision log." [Remove group] [Keep].
- **AI triggers (per dialog emission):** the interview timer registers activity; the consult dialog is cached;
  if **Auto Questions** is on → four parallel jobs (sick questions, sick exams and, on sick visits, preventive questions
  and exams) via `POST /soap-note/:id/get-questions` `{preConsultDialog, consultDialog, suggestedQuestions:"[]",
  llmModel, isPhysicalExam, questionMode, wellDuringSick?, nonBillableDiagnoses?}`; if **Auto Assessment** is on →
  `POST /soap-note/:id/update-soa-questions` `{preConsultDialog, consultDialog, suggestedQuestions, includeSO:false,
  includeA:true, includeQuestions:false, includeProvidersInstructions:true, llmModel, isReasoning,
  includeFindingsForDiagnosis, includeScreening, wellDuringSick?, assessmentDirectives?}` — the response's `soapNote`
  replaces the note after re-applying the provider's placement directives, `suggestedQuestions` may refresh the list,
  `billableUpgrades` are recorded as verified codes; the well-during-sick run only updates overall health summary,
  patient education and plan. Whenever the assessment did not run (Auto Assessment off) the dialog is just saved:
  `POST /soap-note/:id/save-dialog {consultDialog, preConsultDialog?}` (returns the note). Each job type is
  **single-flight with one queued follow-up** (the newest request waits; older pending ones are dropped); the sick and
  well assessments block each other. Questions marked "Billable Specificity" are dropped from the current list before a
  new request unless non-billable diagnoses are passed. (A `PATCH /soap-note/:id/consult-ai {dialog, llmModel}` path
  that would show "… was turned off: entries were detected and added to the record." also exists in code but has no
  caller in the UI.)
- **Other actions:** Refresh questions / Refresh assessment (manual triggers using the last dialog); visit-type switch
  (header, parent) re-runs the dialog; hovering a diagnosis count shows the hover card after 300 ms.
- **States:** status dots per job (idle/loading/success/error); verification ring (see Part B); TBD bar hidden when
  empty unless decisions exist; empty problem list text.
- **API:** `GET /soap-note/:id/suggested-questions`, `PATCH /soap-note/:id/suggested-questions/:sqId`,
  `POST /soap-note/:id/get-questions`, `POST /soap-note/:id/update-soa-questions`, `POST /soap-note/:id/save-dialog`,
  `POST /soap-note/:id/multi-differential-diagnosis` (multi-LLM mode), `POST /gen-ai/compare-contrast/get-differentialdiagnosis
  {dialog}` (legacy compare/contrast differential), `GET/POST /soap-note/:id/placement-decisions`,
  `POST /soap-note/:id/placement-decisions/:decisionId/revert`, diagnosis catalog search (Part B), master problem list
  import (Part A/C).
- **Rules:** feature flags can hide "move TBD to differential", "import from master problem list", "add group" and
  "move problem list to differential"; on well visits differential moves are not offered; panel widths/heights are
  kept in a per-session UI store.
- **UX notes:** four simultaneous panels plus floating cards, bars, toasts and a dock — very dense; three different
  "Visit mode" toggles control one shared mode; status is communicated by tiny dots; long explanatory tooltips carry
  important rules ("the assistant will always emit it…"); manual refresh only appears when automation is off.
- **Kit mapping:** panels → `card`; visit-mode toggles → `choice` (segmented); counts → `status`/badge; refresh →
  icon button; dividers → **NEW: resizableSplitPane**; question/exam lists → **NEW: aiSuggestionList** (accept/ask,
  dismiss, explain, persist state); differential → **NEW: codedTermList** (Part B); decision chips → **NEW:
  decisionLog**; confirmations → `dialog`.

### To-be-decided bar (`app-to-be-decided-bar`)
- Red-tinted label "To Be Decided" (icon check_circle_outline) + the TBD decision chip; then one chip per problem whose
  type is `TOBEDECIDED` (name + ICD-10 code when catalog-linked; tooltip = AI supporting evidence or name). With actions
  allowed each chip is a menu button (caret) → menu heading "Decide: <name>" + "Move to Differential (from To be
  decided)" (if allowed), "Move to Problem list (from To be decided)", "Remove from To be decided" (red). Locked chips
  show the lock reason. Empty: "Nothing left to decide." (only when TBD decisions exist).
- **Rule:** TBD items block plan generation and finalization (see pipeline). **Kit:** `rail` of chips + menu →
  **NEW: triageChipBar**.

### Placement decisions bar / Decision log (`app-placement-decisions-bar`)
- **Trigger:** pill button (icon gavel) "Decision log" + count of decisions in force (global), or a compact chip per
  list (DIFFERENTIAL, PAST, TOBEDECIDED) showing only the count. Tooltip: "Decision log - N decisions in force; the
  assistant holds to them on every refresh. Click to review or revert." / "N decisions hold on the <list> - the
  assistant follows them on every refresh. Click to review or revert.". Hidden when there are no decisions.
- **Global popup** (720 px menu): header "N in force · M logged" + hint "Newest first · undo only on the latest decision
  of each item"; rows newest first: icon (add / delete / swap_horiz / playlist_add / check / edit / undo), description
  ("Added "X" to Problem list", "Removed "X" from Differential group 2", "Moved "X": To be decided → Problem list",
  "Added group "G"", "Kept group "G"", "Adjusted group "A" → "B"", "Reverted: "X""), relative time, tags "reverted" /
  "superseded", and an undo icon (only latest decision of each item, not for reverts). Row tooltip explains the effect
  ("Removed from Differential. The assistant will not bring it back on any list. Reverting puts it back there." …).
- **Per-list popup:** header "<List> · your decisions" + hint "The assistant keeps to these · ↶ undoes one"; sections
  **Added** (rows: name, "from catalog"/"from DD|PL|TBD", "· g2"/"· ungrouped") and **Removed** (name, "→ PL g1"), groups
  shown with a layers icon and "kept"/"adjusted".
- **Undo tooltips:** "Revert - put "X" back on <list>", "Revert - move "X" back to <list>", "Revert - delete the empty
  group "G"", "Revert - hand "G" back to the assistant", "Revert - restore the previous name … and description",
  "Revert - bring the group "G" back, empty (its diagnoses are not restored)".
- **Decision model:** `{decisionId, decision: ADD|KEEP|ADJUST|REMOVE|MOVE|REVERT, subjectKind: DIAGNOSIS|GROUP, name,
  icd10Code?, globalDiagnosisCatalogId?, fromType/toType: DIFFERENTIAL|PAST|TOBEDECIDED, groupNumber?, diagnosisGroupId?,
  details?, priorName?, priorDetails?, chainKey, createdAt, revertedBy?, revertible}`; the latest non-reverted decision
  per `chainKey` is "in force". Recorded via `POST /soap-note/:id/placement-decisions` (response = full log + optional
  `addedDiagnosis` link); reverted via `POST …/:decisionId/revert`. Locally the app also keeps **directives** (REMOVE,
  MOVE, DISMISS_GROUP, ENSURE_GROUP, CONSIDER_GROUP) that are re-applied to every AI assessment result, with fuzzy
  diagnosis matching (same ICD-10, or normalized names ignoring "unspecified/NOS/initial encounter", same 3-character
  code family with a shared significant word).
- **Kit:** **NEW: decisionLog** (audited list of user overrides of AI output with per-item revert).

### Decision undo stack (`app-decision-undo-stack`)
- Bottom-centre stack (≤4 banners, `role=status aria-live=polite`), each: gavel icon, message (e.g. "Moved "X": …"),
  **Undo** (when revertible) and ✕ ("Dismiss"); auto-dismiss after 8 s. Undo calls the revert endpoint.
- **Kit:** **NEW: undoToast** (stackable action toasts with undo; generic).

### Interview transcriber panel (`app-np-interview-transcriber-panel`)
- Wrapper that renders the **assessment confidence panel** and the **enhanced transcriber dock** (inputs: auto-conclude
  %, reasoning, complexity %, complexity details, assessment status, dialogs, note number/id, read-only, transcriber
  version, drawer open). Mode `consult`, usage operation `soap-note-consult-transcription`.

### Assessment confidence panel (`app-np-assessment-confidence-panel`)
- **Collapsed** (floating card bottom-left, 62 px tall): double ring gauge (outer = auto-conclude %, inner = the app's
  visit "score" = complexity %), the average as the big number (`aria-label` "Overall progress N percent"), two small
  metrics with tooltips ("Auto conclude: N%, Auto conclude reasoning: …", "<score name>: N%") and a status word:
  "Building..." (assessment running), "Ready" (≥80), "Progressing" (≥55), "Gathering".
- **Expanded** (click; 400 × 380): tabs **Auto-conclude** (big % + reasoning text, default "Continue the interview to
  build the auto-conclude assessment.") and **<score name>** (elements of medical-decision-making complexity — default
  "PROBLEMS_ADDRESSED" — each with sub-dimension status dots and "N gap(s)"; the selected element shows its top tip
  (default "No immediate documentation action identified.") and **See all gaps / Hide** listing sub-dimensions with
  Done / Partial / Missing badges and the suggested documentation action); empty "… score details will appear after
  the assessment is generated.".
- **Data:** `assessment.autoConcludePercent`, `autoConcludeReasoning`, `complexityPercent`, `complexityDetails.elements[]
  {key, title, subDimensions[{title, status: done|partial|missing, action}], topTip}`.
- **Kit:** `meter` (ring) + `tabs` → **NEW: encounterReadinessGauge**. **UX:** the score is branded and unexplained;
  the gauge mixes two different metrics into one number.

### Diagnosis hover card (`app-np-diagnosis-hover-card`)
- Fixed-position white card at the mouse position showing the hovered diagnosis text; appears 300 ms after hovering a
  diagnosis count, hides on leave. **Kit:** tooltip (part of `card`).

### Interview timer
- Shown for visit notes in `PRECONSULT_INTERVIEW` and `CONSULT_INTERVIEW` (header badge and NP step 1 corner badge
  "Interview timer", icon timer, `mm:ss` or `h:mm:ss`, a pulsing dot while live; tooltip "Xm Ys elapsed").
- **Rules:** the clock **starts on the first transcription/dialog activity**, accumulates per phase into the note fields
  `preConsultInterviewDurationMs` / `consultInterviewDurationMs` (loaded on entering the phase), ticks every 1 s and is
  saved with `PATCH /soap-note/:id {<field>: ms}` when the phase changes or the page is destroyed. A 5-second save timer is
  re-armed on every tick, so **no intermediate save happens while the clock runs** (a crash loses the session's time).
  It never pauses on silence once started (only on leaving the phase).
- **Kit:** **NEW: elapsedTimer** (start-on-activity stopwatch persisted per phase).

## NP step 1b — Multi-LLM assessment (`app-np-step1b`)

- **Entry:** state `SOAPNOTE_CONSULT_MULTI_LLM_ASSESSMENT` (after "Start with assessment" → Confirm and Run).
- **Layout:** two resizable panels (20–80 %, default 50/50).
  - **Left**: tabs **Assessment** | **Provider Instructions**; an **Edit All / View All** toggle (cards edit mode,
    `aria-pressed`) on the Assessment tab when editable. Assessment tab = the assessment form (Part B) with plan-order
    linking hidden; Provider Instructions tab = the plan-instructions transcriber.
  - **Right**: header "Multi-LLM Analysis" with a segmented **Consolidated / Expanded** view switch and a
    **Comprehensive Analysis** switch ("ON"/"OFF", disabled while fetching, "Fetching..." badge). Consolidated:
    "Consolidated Differential Diagnosis" (verification ring + the differential with problem list; descriptions hidden
    when reasoning is shown). Expanded: "Individual LLM Analysis" — a grid (1–5 columns) with one column per model that
    answered (four named models from three vendors by default), each the per-model differential list
    (`app-differential-diagnosis-all-llms`, Part B).
- **Behaviour:** on open and whenever the consolidated assessment object changes, all diagnoses are verified against
  ICD-10 (verification coordinator). Turning **Comprehensive Analysis ON** while no generation is running calls Next
  (i.e. continues the pipeline: verification gate → validation → S/O+plan generation) — effectively "fetch reasoning and
  continue"; confusing.
- **Next** → `EDIT_SOAP` via the single-LLM generation with `includePlan`. **Back** → `CONSULT_INTERVIEW`.
- **Data:** `llmResponses` map model → differential list; `diffDiagnoses[].supportedCount/supportedBy` (how many models
  proposed it) merged client-side across reloads.
- **Kit:** `tabs`, `choice` (segmented), `toggle`, grid of `card`s → **NEW: modelComparisonGrid**.

## NP step 2 — Visit-note editor host (`app-np-step2`)

- **Entry:** `EDIT_SOA`, `EDIT_SOAP`, `PLAN_FINALIZED`, or addendum mode.
- **Purpose:** hosts the full S/O/A&P form layout (`app-soap-note-form-layout`, documented by the parent and forks
  A/B/C) with: read-only = `!canManualEdit && !addendum`; `canGeneratePlan` (not in addendum); `showGenerateCitations`
  (visit note on plan-edit step) and `generatingCitations`; outputs regenerate-medications requests, manual medication
  edits and citation generation. The layout is re-mounted whenever the state changes.

## NP step 4 — Completed note (`app-np-step4`)

- **Entry:** `CONSULT_COMPLETE` or `CLOSED` (not in addendum mode).
- **Layout:** two side-by-side cards. Left: **visit summary PDF** (`app-visit-summary-pdf`; send-by-email function wired
  — workflow section). Right (visit notes only): **Visit Note PDF** card (icon medical_services) with header actions:
  when a PDF exists [**Regenerate**] (spinner "Regenerating...", disabled in read-only), [Full Mode] (fullscreen
  viewer), [Download]; when none [**Generate PDF**] ("Generating...") and, in read-only, "No Visit Note PDF available.".
  Body: the PDF in an iframe (fetched as an authenticated blob from `/reports/get-file`), or "Unable to Load Visit Note —
  The stored PDF could not be retrieved. Use Regenerate to create it again." (read-only: "Ask the provider who owns this
  note to regenerate it."), or, when no PDF, the live note preview (narration-aware).
- **API:** visit-note PDF `GET /reports/get-<app>-manual-soap-report/:soapNoteId` (`?includeSources=true` when "Include
  sources in export" is ticked) or `GET /reports/get-<app>-soap-narration-report/:id` when the note has a narration →
  `{pdfUrl, soapNarration?}`; the visit-summary PDF is `GET /reports/get-<app>-soap-report/:id` (generated automatically for
  closed notes when missing).
- **Kit:** `card` + **NEW: pdfViewer** (inline/fullscreen/download, auth blob).

## Order-only step 1 — Order interview (`app-order-only-step1`)

- **Entry:** state `CONSULT_INTERVIEW` and `soapNoteType = ORDER_ONLY` (not re-issues).
- **Layout:** top **"responding to" card** (`app-order-note-responding-to-card`, which report/result the order note
  answers — Part C/A); below, like RN step 1: Transcriber panel (70 %, version switch, mode `consult`, usage
  `order-only-transcription`) | divider | plan preview (status dot titles "Idle" / "Processing PLAN call..." / "PLAN call
  completed successfully" / "PLAN call failed"; preview in consult-interview mode).
- **Behaviour:** each dialog emission → `POST /soap-note/:id/generate-plan-order-only {dialog, llmModel,
  isOrderOnlyInterview:true}` (serialized with one queued follow-up) → the response note (plan) replaces the preview.
  Next → `EDIT_SOAP` (tab "Plan" only).
- **Kit:** as RN step 1.

## Transcribers (voice capture) — shared behaviour

Three generations co-exist; every step that records shows a **version switch** ("Switch to v1.0" / "Switch to v2.0",
global setting "use new transcriber", default **v2**; switching is blocked while the speech provider is connected or a
telehealth session is active).
- **Common contract**: inputs `soapNoteId`, `soapNoteNumber`, `usageOperation` (usage metering key:
  `soap-note-preconsult-transcription`, `soap-note-consult-transcription`, `order-only-transcription`,
  `soap-note-providers-instructions-transcription`; official letters use `official-letter-transcription` with entity
  type WORK_NOTE), `mode` (`preconsult` | `consult`), `patientUser`, `actualDialog` (saved dialog to preload), `testDialog`
  (canned demo lines), `readOnlyMode`. Output `dialogString {isComplete: boolean, dialog: string[]}` — one string per
  final utterance (words joined; corrected words used when "Auto Correct" is on). The parent persists the dialog as a
  newline-joined text (`preConsultDialog`, `consultDialog`, `providersInstructions`).
- **Transcript lines** are cards (light-blue, left accent bar) in a virtual-scrolling list; each word is coloured by
  recognition confidence (≥0.95 or unknown: dark grey; ≥0.85: gold; ≥0.70: orange; lower: red; AI-corrected words: blue
  with tooltip "Original: "x" → Refined: "y"" or "Confidence: 93.4%"). A line can be **edited in place** (click → input;
  Enter = "Save changes", Esc/✕ = "Cancel editing") with per-line **Undo / Redo** stacks; edits re-emit the dialog. Empty
  state: "No transcriptions yet — Start speaking to see your transcriptions here".
- **Typed input**: a text box "Type your message and press Enter to send..." adds lines manually (split into sentences
  on . ? !); disabled in read-only ("Disabled in readonly mode").
- **Header strip**: switch **Auto Correct / Original** (show AI-refined vs raw words), **Language** select (English,
  Spanish, Arabic, French, Urdu; default English; tooltip "Select spoken language" / "Stop transcription to change
  language"), session name pill, status dots **Backend** ("Backend Connected"/"Backend Disconnected", with "Retry
  Connection" button) and the **speech provider** ("<provider> Connected/Disconnected"; English routes to streaming STT
  vendor A, every other language to vendor B), "Reset transcriber" button.
- **Recording controls (bottom)**: idle → mic button "Start recording" / "Start Microphone Recording"; connecting →
  spinner ("Connecting to <provider>..." in both versions) ; recording → live
  waveform button "Stop Recording" + red "Recording in progress" indicator and status text "Listening..."; stopping →
  "Stopping..." (waits for the final transcript; forced reset after a timeout). Video: "Start Video Call" (only when the
  appointment is not in-person; otherwise disabled "Video call not available for this appointment"; disabled "Video call
  disabled during microphone recording"), during a call "Stop Video Call Transcription"; the mic is disabled "Microphone
  disabled during video call transcription".
- **Connection resilience**: websocket (socket.io) to the transcription backend with auto-reconnect (backend retry 3 s;
  provider retry 5 s, max 5 attempts); while recording, a disconnect shows a red **reconnection overlay** ("Network
  disconnected, retrying... (Attempt n/5)", "<provider> disconnected, retrying...", "✓ Reconnected Successfully",
  "Network connection failed after 5 attempts. Please check your connection and try again.", "Reconnection failed after 5
  attempts. Please click the record button to restart.") with a **continuous beep alert** until resolved and success
  beeps on recovery; audio is buffered locally during the outage and replayed (in-flight chunks restored).
- **Errors shown in the status line**: "Authentication required. Please log in to use transcription.", "Microphone
  permission denied. Please allow access and try again.", "Error accessing microphone. Please check permissions.",
  "Microphone access was lost. Please check your browser permissions and try again.", "Error: Backend disconnected.
  Please check your connection or log in again.", "Error: Too long to connect to <provider>. Please try again.",
  "Transcription already in progress in another session." / "Another session is already transcribing this meeting."
  (duplicate-session guard by the backend).
- **Audio pipeline**: microphone via `getUserMedia` → AudioWorklet (16 kHz, mono, 16-bit, 4096-sample buffers) → chunks
  over the socket; or **meeting audio** received from the telehealth window via `postMessage` (audioStreamStarted,
  AUDIO_CHUNK Int16 buffers, AUDIO_STREAM_STOPPED, MEETING_ENDED) and reconstructed by a receiver worklet.
- **Logging**: verbose client logs are kept in IndexedDB (session-scoped, quota-trimmed) and uploaded in chunks to the
  backend (`/transcription/logs/upload`, `/transcription-new/api/logs/session`); optional error reporting service.
- **Navigation guard**: while any transcriber is recording/connecting/stopping, **Back/Next** show the "Transcription in
  progress" dialog (see pipeline). Leaving the page by other means is **not** guarded: the route declares a
  can-deactivate guard but the editor component does not implement it, so recordings are torn down on navigation
  (the v1 transcriber has its own "close meeting?" confirmation that only runs when invoked directly).
- **Kit mapping**: **NEW: voiceDictation** (record/stop/connecting/stopping states, live waveform, language, provider
  status, typed fallback) + **NEW: liveTranscript** (virtualized editable utterance list with confidence colouring,
  per-line undo/redo, corrected-vs-original toggle) + **NEW: connectionBanner** (reconnect overlay with attempts).
- **UX notes**: two transcriber versions plus an "enhanced" wrapper triple the surface; vendor names leak into the UI;
  the beep alert and full-red overlay are alarming mid-consult; no speaker labels are shown (lines are not attributed to
  clinician/patient in the UI); confidence colours have no legend.

### Transcriber v2 (`app-transcriber-new`) — specifics
- UI state machine (status text in brackets): INITIALIZE ("Start recording") → STARTING ("Starting...") →
  TRANSCRIPTION_SETUP_INITIATED → TRANSCRIPTION_SETUP_INPROGRESS → TRANSCRIPTION_SETUP_READY ("Listening...") →
  TRANSCRIPTION_STOPPING ("Stopping...") → TRANSCRIPTION_STOPPED; side states CONNECTING, CONNECTED, DISCONNECTED
  (overlay if recording), RETRYING (attempt n), ERROR (overlay), PERMISSION_DENIED, TRANSCRIPTION_SETUP_FAILED,
  TRANSCRIPTION_SETUP_DENIED (duplicate session). Partial (non-final) text is discarded or finalized on disconnect.
- **Telehealth shell**: "Start Video Call" opens an embedded telehealth **iframe window** (permissions microphone,
  camera, autoplay, display-capture, clipboard) inside the transcriber with layouts *join* → *expanded* (in meeting),
  *pip* (picture-in-picture, draggable) and *pill* (minimized bar showing "Telehealth Consultation", "N participant(s).
  hh:mm:ss"); toolbar: "Larger window (80% of screen)", "Default window size", "Picture in picture", "Minimize to bar",
  "Expand panel", "Drag", "Close telehealth", a "Transcription on" indicator. Handshake: the iframe posts
  a `…_WINDOW_READY` message (named after the video vendor) → the app posts `INIT_AUTH {authToken, userId, userName, soapNoteId, patientName,
  preferredContactMethod, smsConsent, smsSubscription, patientId, autoJoin:false, mode}` to the configured telehealth
  origin → `INIT_AUTH_ACK`; the iframe then sends `TELEHEALTH_TIMER_TICK`, `TELEHEALTH_PARTICIPANT_COUNT`,
  `TELEHEALTH_TRANSCRIPTION_STATUS`, `TELEHEALTH_MEETING_STATE`; the app posts transcription status back. Closing asks
  "**Close Video Meeting?** — You have an ongoing video meeting. Closing this will end the meeting for all participants.
  Are you sure you want to close the meeting?" [Cancel] [**Close Meeting**].
- Meeting availability: `GET /soap-note/:id` → video allowed only when `inPerson === false`; otherwise alert "Video call
  is not available for this appointment. This may be an in-person appointment.".

### Transcriber v1 (`app-transcriber`) — specifics
- Same visual contract; connects to the older transcription server; supports several backend recognizers (cloud
  streaming STT, an open-source speech model, a third streaming STT vendor) and "refined transcription" (AI word
  corrections). Opens the video meeting in a **pop-up window** (1400×900; "Failed to open meeting window. Please allow
  popups for this site.") and passes auth by `postMessage`. Hidden testing section ("Patient-Doctor Dialog" textarea
  "Enter patient doctor dialog..." [Close] [Save] that loads canned lines and a button to inject them one by one) and a
  session-stats toggle. Reconnect: 5 attempts with back-off, "Reconnecting... (Attempt n/5)".

### Enhanced transcriber dock (`app-transcriber-enhanced`, NP step 1)
- Hosts v1 or v2 **invisibly** and draws its own **footer dock**: status items **Backend**, provider label and **REC**
  (dots), mic actions (Start recording / End transcription session (when the reconnect overlay is up) / Stop recording;
  "Please start recording from the tele-health window to start transcription" when in meeting mode), Video call / "Video
  call unavailable", "Reset transcriber", a **Transcript** button (icon forum) that opens a right **drawer**
  ("Live Transcript", Active "Conversation capture in progress" / "Conversation capture paused", the same editable list
  with Undo/Redo, empty "No transcriptions yet. Start speaking or type below.", an input "Type a message instead of
  speaking..." [Send], hint "Press Enter to send or use the microphone for voice input", [Close]), a **Spoken language**
  select ("Select spoken language"), and a **Transcriber version** select (v2.0 / v1.0). `aria-label` "Transcription
  controls". Polls the hidden core every 100 ms to mirror its state.

### Audio analyzer (`app-audio-analyzer`)
- Live audio visualization on a canvas: **waveform** (line or compact bars, smoothing 0.85, amplitude ×4) or **FFT**
  spectrum (fft size 2048), from the current `AudioContext` + `MediaStream`. Used inside the stop-recording button.
  **Kit:** part of **NEW: voiceDictation** (level meter).

## Plan instructions transcriber (`app-plan-instructions-transcriber`)

- **Where:** "Provider Instructions" tab in NP step 1b and the "Plan Instructions" tab in `EDIT_SOA` (form tabs);
  order-only notes label it "Additional Information (internal only)".
- **Header:** "Transcription v2.0/v1.0", **Mode** select — "Hybrid (AI + Provider)" (`DEFAULT`) | "Provider Only"
  (`PROVIDER_ONLY`) (an `AI_ONLY` value is also accepted from data); button **Update provider instructions from consult
  interview** (tooltip "Extract plan instructions the doctor stated in the consult interview"; disabled without a consult
  dialog or in read-only) → `update-soa-questions` with `includeProvidersInstructions:true` only, progress "Updating
  Provider Instructions..." (24 s), result replaces the instruction lines; transcriber version switch.
- **Body:** a transcriber (usage `soap-note-providers-instructions-transcription`) preloaded with the saved
  instructions (one line per row). Every change is saved **600 ms debounced** via `POST /soap-note/:id/save-dialog
  {providersInstructions}` (flushed on destroy); error only logged ("Failed to save provider instructions").
- **Rule:** the mode and text feed plan generation (`providersInstructions`, `providerInstructionMode`).
- **Kit:** `field` (select) + **NEW: voiceDictation** + **NEW: liveTranscript**.

## AI draft review (draft banner, field/group toggles, draft manager)

- **When:** the note has `activeDraftSection` ∈ `SO` ("Subjective & Objective"), `PLAN` ("Plan"), `SOP` ("Subjective,
  Objective & Plan") (an `ASSESSMENT` section exists in the enum but drafts are enabled only for PLAN, SO, SOP). The draft
  is loaded with `GET /soap-note/:id/draft` → `{soapNoteId, section, startedByUserId, uncheckedKeys[]}`; history
  `GET /soap-note/:id/draft/history` exists.
- **Ownership:** only the provider who started it (`startedByUserId` = current user) reviews it. Others see a **blocking**
  amber banner (icon lock) "<Section> AI draft in progress — Started by <name or "another provider">. The rest of the note
  is read-only until they finish." and the other sections become read-only/hidden by rank (Assessment < S/O < Plan).
  While a draft is active, header buttons whose key starts with READY or EXPORT are hidden and the master-list export is
  skipped.
- **Owner banner** (sticky at the top of the editor, gradient, icon rate_review): title "<Section> AI draft in review",
  pill "Saved"/"Saving…", subtitle "Untick anything you do not want, then mark it done. Nothing is visible outside this
  note until you do." Actions: **Keep all** ("Tick everything — nothing will be cleared"), **Clear all** ("Untick
  everything — all of it will be cleared when you save"), **Undo** ("Undo the last keep/clear change"; up to 40 steps),
  **Discard draft** (danger; "Remove everything the AI generated and go back a step"), divider, primary **Finalize plan**
  / custom label (tooltip "Apply your ticks: unticked items are removed and the note leaves AI draft"; busy "Saving…").
  On the V3 plan-finalize step the banner reads "Untick anything you do not want, then finalize. That saves the draft and
  marks the plan final in one step." with primary **Finalize Plan** ("Finalizing…", tooltip "Apply your ticks, save the
  draft and mark the plan as finalized"); while field writes are pending the primary tooltip is "Saving your changes — this
  will be available in a moment".
- **Per-item ticks:** every AI-created row in the reviewable lists gets a checkbox — plan: lab, imaging, procedure,
  referral orders, vaccinations, medications; S/O: allergies, family/past-medical/social/surgical histories, screenings,
  medications, vaccinations (keys `<list>:<id>`; rows without an id or marked new are not reviewable). **Per-field
  toggles** (`app-draft-field-toggle`, pill "Will be kept" ✓ / "Will be cleared", tooltips "Keeping this. Untick to clear
  it when you finish." / "Will be cleared when you finish the AI draft. Tick to keep it.") on plan fields (education,
  follow-up, immediate actions, visit summary) and S/O fields (chief complaint, reason for visit, every HPI field, general
  appearance, physical exam text and the 16 system exam fields, lab/imaging/other results, comments, patient summary,
  LMP and pregnancy fields, all ROS fields, all "No known …" flags). Hidden when the value is empty and still ticked.
  **Group toggles** (`app-draft-group-toggle`; groups HPI and Physical exam): "All will be kept" / "Some will be cleared" /
  "All will be cleared", tooltips "Keeping all of <label>. Untick to clear the whole section." / "Some of <label> will be
  cleared." / "All of <label> will be cleared when you finish.". Editing a draft field re-ticks it automatically. Ticking
  a diagnosis can tick/untick all plan rows linked to it.
- **Saving selection:** every change is debounced 400 ms → `PATCH /soap-note/:id/draft/selection {uncheckedKeys}`; Keep
  all / Clear all → `PATCH /soap-note/:id/draft/selection/all {cleared}` (server returns the new `uncheckedKeys`).
- **Keep all + controlled medications:** if unticked plan medications include controlled substances (`medType
  CONTROLLED`): "Controlled medications in selection — Keeping everything ticks N controlled medication(s) back on.
  Controlled substances require extra caution. Are you sure you want to include them in the plan?" [Keep all].
- **Done (outside the plan-finalize step):** "Save AI draft — N unticked item(s) will be permanently removed from this note.
  Everything still ticked is kept. Continue?" (or "Nothing is unticked, so everything will be kept and the note will leave
  AI draft. Continue?") [Save AI draft] [Keep reviewing] → ensure the background S/O generation finished (else progress
  "Finishing Subjective & Objective..." or retry "Subjective & Objective Generation — Could not generate the Subjective &
  Objective for this visit note. Saving the draft needs it. Would you like to retry?") → save selection → `POST
  /soap-note/:id/draft/apply` → updated note (draft cleared). Errors: "Could not save the AI draft — The note was not
  changed. Please try again." / "Could not keep the AI draft items — …".
- **Discard:** "Discard AI draft — Everything the AI generated in this draft will be permanently removed and the note will
  go back a step so you can redo it. This cannot be undone. Continue?" [Discard draft] [Keep reviewing] → abort background
  S/O, untick everything, `POST /soap-note/:id/draft/apply {rewindToConsultInterview:true}` → note returns to its earlier
  state (usually the consult interview). (A plain `POST /draft/discard` exists but the UI uses the rewind path.) Error
  "Could not discard the AI draft — …".
- **Finalize Plan with a pending draft** applies the draft first (see Finalize Plan).
- **Kit:** **NEW: aiDraftReview** (sticky review bar + per-item/per-field keep toggles + group tri-state + undo +
  apply/discard) — a generic "review AI changes before they land" pattern.
- **UX notes:** the default primary label "Finalize plan" appears even for S/O drafts; unticked = deleted permanently on
  save; tick state is spread over many small pills; controlled-medication warnings appear only on Keep all.

## Placement of the master-list import/export AI (cross-reference)

- **Import from Master Lists** (`app-import-soap-note-dialog`, title "Import from Master Lists", 95 vw ≤ 1200 px): opens
  automatically for a visit note that is not complete/closed and has no pre-consult or consult dialog yet (fresh note),
  or from the PHR menu. Loads the patient's bulk master lists `GET /master-export-bulk/patient/:patientId` and the
  previous visit's height `GET /soap-note/import-vitals-data?patientId&currentSoapNoteId` (row "Vitals — From previous
  Visit note (<date>) Height: x", pre-ticked). Text "Select the items you want to import." with groups **From master
  lists → Subjective**: Past Medical History, Surgical History, Medications, Allergies, Vaccinations, Screenings, Family
  History, Social History — each listing only active items (no end date) or the "No known …" flag rows ("NKA (No Known
  Allergies)", "NKDA (No Known Drug Allergies)", "Patient reports no current medications", "No Known Past Medical History",
  "No Known Surgical History", "NKFH (No Known Family History)", "No Known Social History", "No Previous Vaccinations",
  "No Screenings Performed"). Footer [Cancel] [**Import (n)**] (disabled at 0 or read-only). Import writes the subjective
  flags and creates the history rows on the note (allergy/PMH/PSH/FH/SH/med/vaccination/screening creates), plus the
  height on the objective. "Loading master list data..." while loading. (Part A documents the generic import dialog
  rows.)
- **Export to master lists after finalize**: AI pre-selects what to export — `POST /soap-note/:id/export-master-suggestions/stream
  {llmModel, subjectiveItems, assessmentItems, planItems}` under "AI reviewing master list exports..." → `{excludedItemKeys,
  anyLlmCallFailed}`; warnings "Partial Suggestions Unavailable — AI could not process some sections, so items are included
  by default." / "AI Could Not Process Some Sections — …"; then the export dialog (960 px; Part A). Toasts "Patient
  information not available", "Master list export is not enabled". Not for order-only notes or AI drafts.

## Multi LLM Complexity Analysis dialog (`app-multi-llm-dialog`) — AI mechanics

- Opened from the CPT/complexity header (Part B documents CPT). On open runs `POST
  /soap-note/:id/generate-multi-llm-complexity/stream {}` under "Running Multi LLM Analysis..." (estimate 6 min) with four
  model status chips (pending → running → completed/error). Result tabs **Combined Analysis** (selectable result options,
  primary pre-selected: complexity level, "Clinical Reasoning:", "CPT Suggestions:") and **Individual Results** (one card
  per model). Error card "Analysis Failed — Failed to generate Multi LLM analysis. Please try again." [Retry Analysis].
  Footer [Recompute] [**Apply Selected Result**] (closes with the chosen result). Single-model variant
  `POST /soap-note/:id/generate-complexity {llmModel, recompute}`.

## Citations and evidence (markers, sources, detail preview, reasoning block)

- **Generate citations** (preview of the plan-edit step, visit notes): `POST /soap-note-citations/generate-detail-preview-all/stream
  {soapNoteId}` under "Generating Citations..." (20 s) / "Generating Detail Citations..." (60 s); then the note is
  reloaded and `POST /soap-note-citations/check-detail-citation-by-soapnote {soapNoteId}` → `{data: boolean}`.
- **Citation markers** (`ap-citation-markers`): superscript numbered circles after A&P text; clicking one turns sources on
  and scrolls the preview to "sources/<n>" (`aria-label` "Go to source n"); hidden in print.
- **Sources section** (`ap-sources-section`): heading "Sources" + note "Reference only, not part of the note"; toggle
  "Show sources"; checkbox "Include sources in export — When checked, Sources are included in export and the Visit Note
  PDF." (switches the PDF to `/reports/get-<app>-manual-soap-report/:id?includeSources=true`); groups per note section
  ("N sources") with numbered entries (link + **Detail preview** button, icon visibility).
- **Detail preview dialog** (`app-detail-preview-dialog`, ≤ 900 px): title "<section> - <title> (<n>)"; loads stored
  reference details `GET /reference-detail?type&id`; if none, generates `POST /soap-note-citations/generate-detail-preview
  {data, type}` → `{data:{relevantSentences:[{sentence, reference, url}]}}`, keeps only sentences whose URL is on a
  trusted-domain allow-list (medical societies and a literature index); loading "Analyzing references and extracting
  relevant details..."; list "Relevant Details from References:" with "Source: …" and "Open reference in new tab"
  (opens with noopener); empty "No relevant details found from trusted medical sources (…)"; error "Failed to load detail
  preview: <message>"; [Close].
- **Diagnosis reasoning block** (`diagnosis-reasoning-block`): collapsible light-blue box "Reasoning" + badge "For provider
  reference only" with the AI's reasoning (spelling highlights injected), default expanded.
- **Kit:** **NEW: citationMarkers** + **NEW: sourcesList** + `dialog`. **UX:** the trusted-source list in the empty text
  names specific publishers; sources are opt-in for export.

## Narration preview (`app-narration-preview`)

- Renders the note's **narration** (`soapNarration`, an AI prose version of the note) from JSON: main sections `{title,
  sections:[{title, contentFormat: bullet|number|…, contentIndent, content:[{text}]}]}` with **bold** markup; used by the
  note preview and the narration PDF (`/reports/get-<app>-soap-narration-report/:id`). The finalize dialog offers a "Default
  Mode / Narration Mode" radio ("Select Mode:") when `showRadio` is passed (workflow section). **Kit:** **NEW:
  documentPreview** (structured outline renderer).

## Spelling suggestions (`app-spelling-suggestions-popover`) — AI/server part

- A note-wide spell checker: whenever note text changes (diffed per field), the whole note is posted **800 ms debounced**
  to `POST /soap-note/:id/spellcheck` → annotations `[{id, field, itemId?, word, suggestions?}]`; flagged words are wrapped
  in highlight spans inside inputs/textareas and the preview (`data-annotation-id`). Focusing/clicking a flagged word opens
  the popover: icon spellcheck, "Spelling Suggestions", "Suggestions for "<word>":", suggestion buttons (apply replaces the
  word in the model and fires input/change → autosave), "No suggestions found", "Loading...". Suggestions come from the
  annotation or `GET /soap-note/spelling/suggestions?word=`. Ignored words are remembered per field/item for the session;
  recent corrections are not re-flagged by late scan results. **Kit:** **NEW: inlineSpellcheck**.

## Avatar page (`/dashboard/visit-note/avatar`)

- **What it is:** a developer demo of a streaming talking-avatar vendor: a grid of **four identical demo panels**, each
  titled "<vendor> Streaming Avatar Demo", with the avatar video and a **Configuration** box: **Select Avatar** (options
  from `GET /<avatar-vendor>/avatars`; default avatar id preset), **Select Voice** (`GET /<avatar-vendor>/voices`),
  interaction mode **Repeat** | **Talk (LLM)**, buttons **Start Session** (green), **Close Session** (red), **Interrupt**
  (orange); **Text Interaction** input "Enter text for avatar to speak" + **Enter** (Enter key sends). The avatar component
  talks to the vendor API directly from the browser (session token via the vendor's token endpoint using an API key from
  the front-end environment, then a websocket stream). Not linked from any menu. Guard: same module permissions as the
  editor.
- **For SOLACE:** treat as out of scope (prototype). If a "virtual intake assistant" is wanted, it must go through the
  backend (no vendor keys in the browser) and be tied to a visit.
- **Kit:** none (prototype). **UX/Security note:** vendor API key shipped to the browser.

## Speech page (`/dashboard/visit-note/<speech-vendor>`)

- Renders **transcriber v2 standalone** (no note bound: no meeting availability, no usage entity, dialog not saved) — a
  test bench for the speech pipeline (language, provider status, record, edit lines). Not linked from menus.

## Roles and permissions in part D (summary)

| Concern | Rule *(from code)* |
|---|---|
| Open the editor / avatar / speech pages | route guard: any of `VIEW_SERVICES, VIEW_APPOINTMENTS, VIEW_SOAP_NOTE_APPROVAL, VIEW_SOAP_NOTE_SIGNED, VIEW_SOAP_NOTE_ADDENDUM, EDIT_ORDER_ONLY_NOTE, VIEW_ORDER_NOTE` |
| Pre-consult steps editable | anyone who can open the note (not read-only/auditor); the "not my note" read-only rule exempts pre-consult states and START |
| Consult steps editable | the note's provider (`doctor.userId` = current user), or a super-admin with the SOAP bypass, or (order-only notes) `EDIT_ORDER_ONLY_NOTE`; others → read-only at `CONSULT_COMPLETE`/`PLAN_FINALIZED`/`CLOSED` |
| AI generation flags | `canGenerateSO`, `canGenerateAssessment`, `canGeneratePlan`, `canManualEdit` all false in read-only, closed and active-addendum states |
| "Healthcare provider" UI (sign buttons, favourites in A&P) | `SOAPNOTE_EDIT_PROVIDER_FIELDS` (permission description: "Use favorites in Assessment and Plan") |
| Supervising provider (approve) | `SOAPNOTE_ACTION_APPROVE_OWN` (+ acting on other providers' notes) — workflow section |
| Auditor (read-only role) | every write is refused client-side: "This action is not available for auditors. <METHOD>:<url>" |
| AI draft review | only the provider who started the draft (`startedByUserId`); others are blocked |
| Settings drawer | visible when the user can manually edit and the step is not plan-edit/complete; interview AI toggles only in the consult interview of non-order notes |
In practice: the **nurse** session (`NURSE_RN`, no `SOAPNOTE_EDIT_PROVIDER_FIELDS`) works RN steps 1–2 and sees consult
steps read-only unless it is the note's provider; the **provider** session (`HEALTHCARE_PROVIDER`, has
`SOAPNOTE_EDIT_PROVIDER_FIELDS`, `SOAPNOTE_SIGN_RECORD`, `SOAPNOTE_START_ADDENDUM`) works all consult steps of its own
notes; **super admin** has the SOAP bypass (can edit others' notes).

## Flows

### Opening a note (entry flow, observed + from code)

```mermaid
flowchart TD
  A["Services list row"] -->|Pre-Consult| B{"state is START or PRECONSULT_*?"}
  B -- no --> E1["Error: Cannot return to pre-consult once the consult is underway or completed."]
  B -- yes --> P["/dashboard/visit-note (no section)"]
  A -->|Consult| C{state}
  C -- START or no note --> CF["Confirm: Start consult without pre-consult?"]
  CF -- Start consult anyway --> Q
  C -- PRECONSULT_INTERVIEW or EDIT, user not read-only --> E2["Error: Cannot open consult while preconsult is in progress…"]
  C -- other --> Q["/dashboard/visit-note?section=SOAPNOTE_CONSULT_INTERVIEW"]
  A -->|View Visit Note| V{"user is the note doctor?"}
  V -- yes --> Q
  V -- no --> R["…&readonlyMode=true"]
  L["Completed notes row → View Visit Note"] --> K["…?section=SOAPNOTE_CONSULT_COMPLETE&fromCompletedTable=true"]
  P & Q & R & K --> S["app-soap-note: id from in-memory navigation service"]
  S --> T{id present?}
  T -- no --> X["console error → after 1 s go to last page or Services"]
  T -- yes --> U["GET /soap-note/:id → resolveDbState → step component"]
```

### Note lifecycle — who moves the state (summary; detailed machine in Part D)

```mermaid
stateDiagram-v2
  [*] --> SOAPNOTE_START: appointment or order note created
  SOAPNOTE_START --> SOAPNOTE_PRECONSULT_INTERVIEW: MA (or HP) opens Pre-Consult
  SOAPNOTE_START --> SOAPNOTE_CONSULT_INTERVIEW: HP Start consult anyway
  SOAPNOTE_PRECONSULT_INTERVIEW --> SOAPNOTE_PRECONSULT_EDIT: Next (AI builds S and O from the interview)
  SOAPNOTE_PRECONSULT_EDIT --> SOAPNOTE_PRECONSULT_COMPLETE: MA Finalize
  SOAPNOTE_PRECONSULT_COMPLETE --> SOAPNOTE_CONSULT_INTERVIEW: HP Consult
  SOAPNOTE_CONSULT_INTERVIEW --> SOAPNOTE_CONSULT_MULTI_LLM_ASSESSMENT: Next (multi-model assessment, optional)
  SOAPNOTE_CONSULT_INTERVIEW --> SOAPNOTE_CONSULT_EDIT_SOAP: Next (AI generates SOAP and plan)
  SOAPNOTE_CONSULT_MULTI_LLM_ASSESSMENT --> SOAPNOTE_CONSULT_EDIT_SOAP: Next
  SOAPNOTE_CONSULT_EDIT_SOA --> SOAPNOTE_CONSULT_EDIT_SOAP: legacy path
  SOAPNOTE_CONSULT_EDIT_SOAP --> SOAPNOTE_CONSULT_PLAN_FINALIZED: HP Finalize Plan (V3 flow)
  SOAPNOTE_CONSULT_EDIT_SOAP --> SOAPNOTE_CONSULT_COMPLETE: HP Finalize SOAP Note or Finalize Order Note
  SOAPNOTE_CONSULT_PLAN_FINALIZED --> SOAPNOTE_CONSULT_COMPLETE: HP Finalize (visit) + sign
  SOAPNOTE_CONSULT_COMPLETE --> SOAPNOTE_CLOSED: Sign and Close or Approve and Close (visit-note-workflow)
  SOAPNOTE_CONSULT_EDIT_SOAP --> SOAPNOTE_CONSULT_INTERVIEW: Back (allowed unless locked)
  SOAPNOTE_START --> SOAPNOTE_CANCELLED: service or appointment cancelled
  SOAPNOTE_CONSULT_INTERVIEW --> SOAPNOTE_CANCELLED: service cancelled
  SOAPNOTE_CLOSED --> SOAPNOTE_CLOSED: addendum Start then Save or Cancel (visit-note-workflow)
```

Guards (from code): read-only users cannot move states. `isStepNavigationLocked` (read-only and PLAN_FINALIZED)
hides Back. To-Be-Decided diagnoses and unverified or non-billable ICD-10 codes block plan generation and finalize
(Part B). Controlled-substance medications need explicit attestation in the draft (Part D). The finalize gates are
detailed in Part D, "Step navigation".

### Part A — Subjective & Objective

#### Field autosave (Subjective / Objective scalar fields)
```mermaid
stateDiagram-v2
  [*] --> Clean
  Clean --> Dirty : user types (value stored locally, preview scrolls to field)
  Dirty --> Dirty : more typing (3 s debounce restarts)
  Dirty --> Saving : 3 s idle OR field blur
  Saving --> Clean : PATCH /subjective/objective/∶id (field) ok → fieldChanged → preview + nav refresh
  Saving --> Failed : error
  Failed --> Saving : shell pending-writes retry (retryOnSave)
  Failed --> Clean : shell revert (revertOnSave puts the old value back)
  Clean --> Clean : blur with unchanged value (no request)
```

#### Record-grid new row lifecycle
```mermaid
stateDiagram-v2
  [*] --> Draft : Add (empty row, focus first required field) / lookup pick
  Draft --> Discarded : required field left empty, focus leaves row (200 ms)
  Draft --> Pending : all required fields filled
  Pending --> Draft : focus still inside row (re-check)
  Pending --> Blocked : blockSaveCondition returns message → toast
  Blocked --> Pending : user fixes fields
  Pending --> Created : 150 ms after leaving row → POST /resource
  Created --> Saving : field commit → PATCH /resource/∶id
  Saving --> Created : ok (server response merged)
  Saving --> Created : conflict → server message toast
  Created --> Deleted : trash → "Delete Confirmation" → DELETE /resource/∶id
  Created --> Created : drag reorder → PATCH /resource/order
```

#### ROS tri-state (item and system)
```mermaid
stateDiagram-v2
  state Item {
    [*] --> Unset
    Unset --> Reported: click
    Reported --> Denied: click (details cleared)
    Denied --> Unset: click
  }
  state System {
    [*] --> Unknown
    Unknown --> Abnormal: click (items unset, "Positive For" = "Reported")
    Abnormal --> Normal: click (all items Denied, texts cleared)
    Normal --> Unknown: click (items unset, texts cleared)
  }
  note right of System
    System value shown = computed from items/text:
    Abnormal if any Reported or Positive-For text, Normal if all Denied.
    Overwriting existing detail asks "Set Main Field".
  end note
```

#### HPI layout change
```mermaid
flowchart TD
  A[User flips Multiple fields / Single field] --> B{HPI has any text?}
  B -- no --> C[PATCH /soap-note/:id hpiMode] --> Z[Done]
  B -- yes --> D[Dialog: Cancel / Clear and switch / Fill … with AI]
  D -- Cancel --> Y[No change]
  D -- Clear and switch --> E[PATCH /subjective/:id all HPI keys = null] --> C
  D -- Fill with AI --> F[POST /soap-note/:id/hpi-mode-transform TO_SINGLE or TO_MULTIPLE<br/>overlay 'Transforming HPI...'] --> G{ok?}
  G -- yes --> H[apply returned hpiMode + subjective HPI fields] --> Z
  G -- no --> I[toast 'Failed to transform HPI with AI'] --> Y
```

#### Which BP feeds "Vital Signs"
```mermaid
flowchart LR
  R[Repeated BP rows] --> M{any MANUALLY_SELECTED?}
  M -- yes --> P[use pinned row]
  M -- no --> AI{any BY_AI?}
  AI -- yes --> PA[use AI-selected row]
  AI -- no --> RU{any COMPUTED_BY_RULES?}
  RU -- yes --> PR[use rules row]
  RU -- no --> L[latest measuredAt, tie → highest order]
  P & PA & PR & L --> V[objective.systolic / diastolic read-only fields]
  R -- zero rows --> N[No BP Recorded = on, reason select shown, default Unknown]
```

#### Master-list sync around a visit
```mermaid
flowchart TD
  O[Open visit note with no interview yet] --> I[Import from Master Lists dialog<br/>height from previous note + PHR lists]
  I -- Import N --> S[POST rows into Subjective lists + PATCH objective height]
  S --> W[Visit documented, edited, AI-generated]
  W --> X[Export Master Data action]
  X --> AI[POST /soap-note/:id/export-master-suggestions<br/>'AI reviewing master list exports...']
  AI --> D[Export Master Data dialog: 9 sections + AI exclusions]
  D -- per section / Export All Selected --> M[create / update / reactivate master list rows; set master no-known flags]
  W -. any time .-> PS[Per-section Import / Export buttons]
```

#### Allergy code verification
```mermaid
flowchart TD
  A[Verify Allergies & Codes] --> B{verifiable rows? names ≥ 3 chars? note id?}
  B -- no --> T[error toast]
  B -- yes --> C[POST /soap-note/:id/search-allergies 'Verifying Allergies & Codes...']
  C --> D{any results?}
  D -- no --> T2['No allergy codes found for any allergies']
  D -- yes --> E[Select Allergies & Codes dialog — perfect matches auto-selected]
  E -- Confirm with changes --> F[Confirm Allergy Replacements] -- Confirm --> G[PATCH each /allergy/:id substance, code, type]
  E -- Cancel --> Z[no change]
```

### Part B — Assessment & clinical decision support

```mermaid
flowchart TD
  A[Diagnosis menu: Add from search] --> B{Well visit?}
  B -- no --> C[Type chooser: DD / PL / Z]
  B -- yes --> C2[Type chooser: PL / Z]
  C --> D[ICD-10 search dialog]
  C2 --> D
  D -->|pick| E[POST /diagnosis + toast 'Diagnosis added']
  E --> F[Row: name, code, billable chip, catalog link]
  F --> G[Set Action Plan / Verification / Likelihood / Group]
  G --> H[PATCH /diagnosis/:id autosave]
  F --> I[Blur code -> GET check-billable]
  A2[Verify Diagnoses & Codes] --> J[POST search-clinical-items]
  J --> K[Clinical selection dialog]
  K -->|replacements| L[Replacement confirm] --> M[PATCH each diagnosis] --> N['Diagnoses Updated']
```

```mermaid
stateDiagram-v2
  [*] --> TOBEDECIDED: assistant parks
  [*] --> DIFFERENTIAL: add (sick visit)
  [*] --> PAST: add / import / favourite
  [*] --> ZCODES: add (Z search)
  TOBEDECIDED --> DIFFERENTIAL: Move To (+action, clears likelihood/risk)
  TOBEDECIDED --> PAST: Move To (+action)
  DIFFERENTIAL --> PAST: Move to Problem List (Provisional/Differential cleared)
  PAST --> DIFFERENTIAL: Move to Differential + choose group (Confirmed cleared; not on well visits)
  DIFFERENTIAL --> [*]: delete (confirm; 10 s undo when dragged)
  PAST --> [*]: delete
  ZCODES --> [*]: delete
  TOBEDECIDED --> [*]: delete
  note right of TOBEDECIDED: blocks plan generation and finalize
```

```mermaid
stateDiagram-v2
  [*] --> not_verified
  not_verified --> verifying: assessment settled +5 s / ring click
  verifying --> verified: Certain match (auto-applied)
  verifying --> suggested: Probable match
  verifying --> unresolved: no match
  verifying --> not_verified: error / cancelled
  suggested --> verified: Apply suggestion
  verified --> verified: choose billable alternative (chosen by you)
  unresolved --> verifying: check again
  note right of verified: non-billable verified rows can open billable alternatives
```

```mermaid
flowchart TD
  S[Interview: AI differential] --> V[Auto verification]
  V --> X{Leave step}
  X -->|verification running| X1[blocked]
  X -->|uncertain or non-billable rows| R[Diagnoses-need-review dialog]
  R -->|Back to interview| S
  R -->|Continue anyway| P
  X -->|all fine| P[Generate plan choice]
  P -->|single LLM| AP[Assessment-for-plan dialog]
  AP --> VAL{Validation}
  VAL -->|TBD left / no dx / no actions| ERR[error dialog]
  VAL -->|some without action| CH[Continue Without Deleting / Delete and Continue]
  CH --> GEN[POST generate-plan]
  VAL -->|ok| GEN
  P -->|thorough assessment| ML[Multi-LLM config -> multi-differential-diagnosis]
```

```mermaid
flowchart TD
  T[CPT tab opens - plan edit state] --> W{Well visit?}
  W -- yes --> WA[Compute preventive code from age + type] --> WS[POST save-cpt-data PREVENTIVE]
  W -- no --> C0{Code saved?}
  C0 -- no --> AI[POST generate-complexity] --> HI[Higher of time vs MDM] --> SV[POST save-cpt-data]
  C0 -- yes --> UI[Show method tabs]
  UI -->|override complexity / method / time 3 s| SV
  UI -->|Compute with Multi LLM| MLD[generate-multi-llm-complexity -> pick result] --> HI
```

```mermaid
flowchart LR
  F0[Finalize Plan / Finalize note] --> F1{Pending writes settled?}
  F1 -- no --> E1['Changes are still saving']
  F1 -- yes --> F2{Any To Be Decided?}
  F2 -- yes --> E2['To Be Decided Items Not Resolved']
  F2 -- no --> F3{Medication safety ok? Part C}
  F3 -- yes --> F4{All ICD-10 billable & valid?}
  F4 -- no --> E4[ICD-10 validation dialog]
  F4 -- yes --> F5{Unlinked orders? not order-only}
  F5 -- yes --> E5[Unlinked Orders: Confirm / Cancel / Link unlinked orders]
  F5 -- no --> OK[Shell confirm dialog]
  E5 -->|Confirm| OK
```

---

### Part C — Plan — orders, favourites, medications

#### Place a lab order (provider)

```mermaid
flowchart TD
  A[Plan / A&P: Add Lab Order] --> B{Path}
  B -- default --> C[Common Lab Orders checklist]
  C -- tick test --> D[(POST /lab-order new row)]
  C -- Search other lab orders --> E[Lab test search dialog]
  B -- Add from search --> E
  B -- Add from favorites --> F[Favourites overlay] --> D
  E -- pick result --> D
  E -- no match --> G[Add Custom Lab Test] -- Create --> H[(POST /lab-order/catalog/custom PENDING_REVIEW)] --> D
  D --> I[Row status: Not Ready Yet]
  I -- Ready All Lab Orders / click pill --> J[Orders confirmation: suggest orderables]
  J -- Confirm & Proceed --> K[(POST /order/confirm-orderables)]
  K --> L[Status: Awaiting → Sample collected → Report uploaded → Result received]
  D --> M[Link diagnosis: auto in A&P group, manual 🔗, batch grid or AI]
```

#### Order readiness state (lab/imaging/procedure/vaccination)

```mermaid
stateDiagram-v2
  [*] --> NotReady: order created (no orderable)
  NotReady --> Ready: confirm-orderables (provider/staff)
  Ready --> Awaiting: orderableValue created (AWAITING_COLLECTION_OR_RESULT)
  Awaiting --> SampleCollected: specimen collected (specimens module)
  SampleCollected --> ReportUploaded: report document uploaded
  Awaiting --> ReportUploaded: external report uploaded
  ReportUploaded --> ResultReceived: results extracted/entered
  ReportUploaded --> PendingApproval: patient-uploaded report (supplement flag)
  PendingApproval --> ResultReceived: clinician approves
  Ready --> NotReady: orderable cleared (edit mode, readings reset)
```

#### Medication safety lifecycle (per plan)

```mermaid
stateDiagram-v2
  [*] --> clear
  clear --> pending: meds changed (unverified fingerprint)
  pending --> checking: 5 s debounce (quiet) / Med Safety click
  checking --> clear: all SAFE
  checking --> findings: any WARNING/ERROR
  checking --> failed: error
  findings --> clear: Mark as Safe (justified) / Regenerate / Replace alternative / Remove
  failed --> checking: Med Safety
  findings --> pending: further edits
```

#### e-Prescribe

```mermaid
flowchart TD
  A[E-Prescribe] --> B[GET soap note → patient]
  B --> C{NKA/NKDA on note but not in master?}
  C -- yes --> C1[Export NKA/NKDA to Master Allergy List] --> D
  C -- no --> D{Note allergies differ from master?}
  D -- yes --> D1[Export to Master Allergy List] --> E
  D -- no --> E[POST create-patient-encounter-with-allergies]
  E --> F[GET patient → external e-Rx id]
  F --> G[E-Prescription dialog: fetch session token → iframe]
  G -- Close --> H[GET get-encounter → reload plan meds]
  H --> I[Rows: SYNCED read-only / NOT_SYNCED / DEFAULT]
  I -- sync menu --> J[Allow without sync / Don't allow without sync]
```

#### Medication e-Rx sync status

```mermaid
stateDiagram-v2
  [*] --> DEFAULT_STATE : created in app
  DEFAULT_STATE --> SYNCED : prescribed in e-Rx and pulled back
  DEFAULT_STATE --> ALLOW_WITHOUT_SYNC : provider "Allow without sync"
  NOT_SYNCED --> ALLOW_WITHOUT_SYNC : "Allow without sync"
  ALLOW_WITHOUT_SYNC --> NOT_SYNCED : "Don't allow without sync"
  SYNCED --> [*] : read-only, delete = archive/restore
```

#### Favourites

```mermaid
flowchart LR
  R[Row ★] --> O[Overlay: toggle mode] -- Add current --> P[(POST /favorite-type)]
  O -- pick --> Q[Apply to row → blur save]
  H[Add from favorites] --> O2[Overlay: add mode] -- pick --> N[New row + save]
  O2 -- Favorite Sets tab --> S[Pick set] --> T[(POST /favorite-set/apply)] --> U[Rows + diagnoses appended]
  O2 -- Create/Edit Set --> V[Favorite set dialog] --> W[(POST/PATCH /favorite-set)]
```

### Part D — AI, voice and the guided step flow

#### Visit-note step state machine (visit note, standard flow; V3 adds PLAN_FINALIZED)
```mermaid
stateDiagram-v2
    [*] --> START
    START --> PRECONSULT_INTERVIEW : MA opens note (no section)
    PRECONSULT_INTERVIEW --> PRECONSULT_EDIT : Next (pre-consult AI call idle)
    PRECONSULT_EDIT --> PRECONSULT_COMPLETE : Next → "Finalize Pre-Consultation" Yes (bg∶ questions, exams, assessment)
    PRECONSULT_COMPLETE --> PRECONSULT_EDIT : reopened without section (MA)
    START --> CONSULT_INTERVIEW : provider opens with section
    PRECONSULT_INTERVIEW --> CONSULT_INTERVIEW : provider opens with section
    PRECONSULT_COMPLETE --> CONSULT_INTERVIEW : provider opens with section
    CONSULT_INTERVIEW --> CONSULT_MULTI_LLM_ASSESSMENT : Next → "Start with assessment" → Confirm and Run [verification gate]
    CONSULT_INTERVIEW --> CONSULT_EDIT_SOAP : Next → "Generate plan" [verification gate, action plans] S/O+plan generated
    CONSULT_INTERVIEW --> CONSULT_PLAN_FINALIZED : Next → "Keep existing plan" (V3, was finalized)
    CONSULT_MULTI_LLM_ASSESSMENT --> CONSULT_EDIT_SOAP : Next [verification gate, action plans]
    CONSULT_MULTI_LLM_ASSESSMENT --> CONSULT_INTERVIEW : Back
    CONSULT_EDIT_SOA --> CONSULT_INTERVIEW : reopened (DB EDIT_SOA maps to interview)
    CONSULT_EDIT_SOA --> CONSULT_EDIT_SOAP : Next → plan generation (disclaimer)
    CONSULT_EDIT_SOAP --> CONSULT_PLAN_FINALIZED : Next → Finalize Plan? (V3) [saves settled, no TBD, med safety, billable ICD-10, linked orders, applies AI draft]
    CONSULT_EDIT_SOAP --> CONSULT_COMPLETE : Next → Finalize (non-V3) [same gates]
    CONSULT_PLAN_FINALIZED --> CONSULT_COMPLETE : Next → Finalize SOAP note
    CONSULT_EDIT_SOAP --> CONSULT_INTERVIEW : Back (or MULTI_LLM if results)
    CONSULT_PLAN_FINALIZED --> CONSULT_INTERVIEW : Back (DB state rewritten)
    CONSULT_COMPLETE --> CONSULT_EDIT_SOAP : Back (owner)
    CONSULT_COMPLETE --> CLOSED : sign / approve (workflow section)
    CLOSED --> CONSULT_EDIT_SOAP : addendum (workflow section)
    CONSULT_EDIT_SOAP --> CONSULT_INTERVIEW : Discard AI draft (rewind)
    CANCELLED --> CONSULT_EDIT_SOAP : opened in cancelled state
```
Order-only notes: `START/CONSULT_INTERVIEW` (order interview, plan generated live) → `EDIT_SOAP` (tab Plan) →
`CONSULT_COMPLETE` ("Finalize Order Note"); re-issues skip the interview. Server writes are monotonic except forced
rewinds (Back from a finalized plan, draft discard).

#### Consult interview AI loop
```mermaid
flowchart TD
    A[Transcriber emits dialog lines] --> B[Timer: mark activity]
    B --> C{Auto Questions on?}
    C -- yes --> Q[get-questions x2 or x4\nsick/preventive x question/exam]
    C -- no --> D
    Q --> D{Auto Assessment on?}
    D -- yes --> E[update-soa-questions includeA\n+ provider directives]
    D -- no --> S[save-dialog]
    E --> F[Apply placement directives\nreplace assessment]
    F --> G[Assessment settled → 5 s → ICD-10 verification]
    E -. busy .-> P[(queue newest request)]
    P --> E
    H[Provider: move/remove/add/keep group] --> I[POST placement-decisions]
    I --> J[Decision log + undo toast 8 s]
    J --> F
```

#### Transcriber v2 recording state machine
```mermaid
stateDiagram-v2
    [*] --> Initialize
    Initialize --> Starting: Start recording (socket connected)
    Initialize --> PermissionDenied: mic refused
    Starting --> SetupInProgress: setup request sent
    SetupInProgress --> Listening: provider ready (TRANSCRIPTION_SETUP_READY)
    SetupInProgress --> SetupFailed: provider error
    SetupInProgress --> Denied: another session already transcribing
    Listening --> Stopping: Stop recording
    Stopping --> Stopped: final transcript received / timeout
    Stopped --> Starting: Start recording
    Listening --> Reconnecting: backend/provider disconnect (overlay + beep)
    Reconnecting --> Listening: reconnected (≤5 attempts)
    Reconnecting --> Failed: retries exhausted
    Failed --> Initialize: Reset transcriber / record again
    Listening --> MeetingAudio: telehealth call audio bridged
    MeetingAudio --> Stopped: meeting ended / Stop Video Call Transcription
```

#### AI draft review
```mermaid
flowchart LR
    G[Plan / S-O generated as AI draft\nactiveDraftSection set] --> R{Draft owner?}
    R -- no --> L[Blocking banner: read-only]
    R -- yes --> T[Tick/untick rows & fields\nPATCH draft/selection 400 ms]
    T --> K[Keep all / Clear all / Undo]
    K --> T
    T --> D{Done?}
    D -- Save AI draft --> BG{Background S/O done?}
    BG -- yes --> AP[POST draft/apply → note leaves draft\nunticked items deleted]
    BG -- failed --> RT[Retry dialog]
    D -- Finalize Plan (V3) --> GATES[Finalize gates] --> AP2[apply + PLAN_FINALIZED]
    D -- Discard draft --> RW[untick all + apply rewindToConsultInterview]
```

#### Placement decision lifecycle
```mermaid
stateDiagram-v2
    [*] --> InForce: provider decision recorded (ADD/KEEP/ADJUST/REMOVE/MOVE)
    InForce --> Superseded: later decision on same item (chainKey)
    Superseded --> InForce: later decision reverted
    InForce --> Reverted: Undo (revert endpoint) — latest decision only
    Reverted --> [*]
```

## Entities

### SoapNote (root; from `GET /soap-note/:id`, observed shape)

| Field | Type | Req | Enum values / notes | Relation |
|---|---|---|---|---|
| soapNoteId | uuid | ✓ | | PK |
| soapNoteNumber | int | ✓ | running number (used for vitals trend) | |
| soapNoteType | enum | ✓ | STANDARD, ORDER_ONLY, CLINICAL | |
| soapNoteState | enum | ✓ | the 12 states (see Flows) | |
| consultSubType | enum | ✓ | SICK_VISIT, WELL_VISIT | |
| flowVersion | string | | "V3" = plan-finalize flow | |
| soapVersion | string | | V1, V2 | |
| hpiMode | enum | | SINGLE_FIELD, MULTIPLE_FIELDS | |
| includeScreening | bool | | default true | |
| inPerson | bool | | in-person vs telehealth | |
| patientType | enum | | NEW, ESTABLISHED, REFERRED | |
| isReissue | bool | | re-issued order note | |
| noteDateInt / noteDateTime / visitDateInt | int / datetime | | yyyymmdd ints | |
| appointmentId | uuid | | | → Appointment (→ ServiceInstance, Visit) |
| patientId / doctorId / clinicId | uuid | ✓ | | → Patient, Doctor (user), Clinic (timezone) |
| subjectiveId / objectiveId / assessmentId / planId | uuid | ✓ | | 1:1 → Subjective, Objective, Assessment, Plan (Parts A–C) |
| visitSummary | text | | AI narrative (Info tab) | |
| soapNarration | text | | narration-mode PDF text | |
| soapPdfUrl / visitSummaryPdfUrl / labOrdersPdfUrl / imagingOrdersPdfUrl / referralOrdersPdfUrl / allOrdersPdfUrl | url | | generated PDFs | |
| complexityLevel | enum | | STRAIGHTFORWARD, LOW, MODERATE, HIGH | |
| complexityReasoning / cptSuggestion | text | | AI E/M output | |
| cptCodingMethod | enum | | COMPLEXITY, TIME, PREVENTIVE | |
| cptCodeId | uuid | | | → CptCode {code, description} |
| consultationDuration | int | | time-based coding | |
| consultDialog / preConsultDialog | text (JSON) | | interview transcripts | |
| consultInterviewDurationMs / preConsultInterviewDurationMs | int | | interview timers | |
| providersInstructions | text | | plan-instructions dictation | |
| investigativeFlowchart | text | | Investigate-tab diagram | |
| activeDraftSection | enum | | e.g. PLAN (AI draft under review) | |
| activeAddendumSoapnote / activeAddendumStartDatetime / activeAddendumUserId | json / datetime / uuid | | addendum lock | → User |
| signedByUserId / signDateTime / approvedByUserId / approvalDateTime | uuid / datetime | | signature and approval | → User |
| carePlanCapturedAt / carePlanCapturedByUserId / carePlanCapturedByName | datetime / uuid / string | | care-plan snapshot | → User |
| e-Rx encounter ids (`eRxVendorEncounterId`, `…Guid`) | string | | external e-Rx encounter | |
| findings[] | {findingId, name} | | AI findings (77 in a sample) | |
| resultLinks[] | | | linked order results (order notes) | → OrderableValue |
| createdAt / updatedAt | datetime | | | |

Child shapes observed: **Objective** has vitals (temperature, heartRate, respiratoryRate, height, weight,
bodyMassIndex, systolic, diastolic, spO2, oxygenFlowRateValue, oxygenConcentrationValue,
bloodPressureDataAbsentReason, headCircumferenceValue, weightForHeightPercentile, bmiForAgePercentile,
headOfcPercentile), generalAppearance, physicalExam + 16 `physicalExam<System>` texts, chaperone flags for breasts and
genital/rectal, labResults, imagingResults, otherTests, comments, repeatedVitals, and
`bloodPressureReadings[] {systolic, diastolic, measuredAt, vitalsSelectionSource, readingSource, orderNo}`.
**Assessment** has comments, wellVisitSummary, overallHealthSummary, autoConcludePercent/Reasoning,
complexityPercent, complexityDetails {version, elements[], an app-specific health score}, `diagnosisGroups[]`,
`diffDiagnoses[]`, `patientProblems[]`, `zCodes[]` (Diagnosis fields: Part B). **Plan** has `labOrders[]`,
`imagingOrders[]`, `procedureOrders[]`, `referralOrders[]`, `medications[]`, `vaccinations[]` (fields: Part C),
education, followUp, immediateActions, comments and labOrdersVerfied. **Subjective** has chiefComplaint,
reasonForVisit, the hpi* fields and the full ROS boolean/details matrix (Part A).

### Part A — Subjective & Objective

| Entity | Field | Type | Req. | Enum values / format | Relation |
|---|---|---|---|---|---|
| Subjective | subjectiveId | uuid | yes | — | 1:1 SoapNote |
| | chiefComplaint | text | no (UI says required) | — | |
| | patientSummary | text | no | RN pre-consult summary | |
| | reasonForVisit | text | no | not editable in the form *(set elsewhere)* | |
| | hpiOnset, hpiLocation, hpiDuration, hpiCharacter, hpiAggravating, hpiRelieving, hpiTiming, hpiSeverity, hpiRadiation, hpiAssociatedSymptoms, hpiPastEpisodes | text | no | OLDCARTS | |
| | hpiDetails | text | no | single-field HPI / details | |
| | hpiWell | text | no | well-visit interval history | |
| | ros<System> (computed), ros<System><Item> | bool/null | no | 12 systems, 63 items (see ROS) | |
| | ros<System><Item>Details | text | no | only when item = true | |
| | ros<System>AbnormalDetails / NormalDetails | text | no | "Positive For" / "Denied" | |
| | lmpDetails | text | no | free text | female |
| | pregnancyStatus / pregnancyStatusEffective | enum / date | no | PREGNANT, NOT_PREGNANT / yyyy-mm-dd | female |
| | pregnancyIntent / pregnancyIntentEffective | enum / date | no | INTENDS_PREGNANCY, DOES_NOT_INTEND_PREGNANCY, UNSURE / visit date | female |
| | comments | text | no | — | |
| | isNoKnownAllergy, isNoKnownDrugAllergy, isNoKnownCurrentMedication, isNoKnownPastMedicalHistory, isNoKnownSurgicalHistory, isNoKnownFamilyHistory, isNoKnownSocialHistory, isNoKnownScreening, isNoKnownPreviousVaccination | bool | no | negation flags; true empties and locks the list | |
| SoapNote (fields used here) | hpiMode | enum | no | SINGLE_FIELD, MULTIPLE_FIELDS | |
| | consultSubType | enum | — | SICK_VISIT, WELL_VISIT | drives HPI layout |
| | visitDateInt / noteDateInt / soapNoteNumber | int | — | yyyymmdd / sequence | |
| PastMedicalHistory | pastMedicalHistoryId, condition, details (≤191), orderNo | uuid, text, text, int | condition | — | N:1 Subjective |
| SurgicalHistory | surgicalHistoryId, name, details (≤191), orderNo | | name | — | N:1 Subjective |
| FamilyHistory | familyHistoryId, relation, details, orderNo | | relation | MOTHER, FATHER, BROTHER, SISTER, SON, DAUGHTER, SPOUSE, MATERNAL_/PATERNAL_GRANDMOTHER/GRANDFATHER, MATERNAL_/PATERNAL_AUNT_UNCLE, FIRST_COUSINS, OTHER | N:1 Subjective |
| SocialHistory | socialHistoryId, typeId, details, occupation, industry, workplace, startDateInt, endDateInt, smokingStatus, yearsSmoked, packYearsQuantity, globalOccupationCatalogId, globalIndustryCatalogId, orderNo | | typeId; details unless employment/tobacco data; smokingStatus for tobacco | smokingStatus: NEVER_SMOKED, FORMER_SMOKER, CURRENT_SMOKER, UNKNOWN | N:1 Subjective; N:1 SocialHistoryType; occupation/industry catalogs |
| SocialHistoryType | socialHistoryTypeId, name | | | catalog (`/social-history-type`) | |
| Medication (patient-reported) | medicationId, name, medicationCode, globalMedicationCatalogId, route, instructions, frequency, timingFrequency, timingPeriod, timingPeriodUnit, lengthValue, lengthUnit, medicationCategory, ndc, isDAW, doseQuantityValue, doseQuantityUnit, adherence, reportedBoolean, notes, startDateInt, endDateInt, timingOfAction, orderNo | | name; timing trio when Custom | route 18 values; instructions 13; frequency ONCE_DAILY…MONTHLY, AS_NEEDED, STAT, SCHEDULED(Custom); timingPeriodUnit s/min/h/d/wk/mo/a; lengthUnit DAYS/WEEKS/MONTHS/YEARS/CONTINUE; category 25; dose units ~80; adherence TAKING_AS_DIRECTED, NOT_TAKING_AS_DIRECTED, PARTIALLY_TAKEN, DOSE_MISSED, STOPPED_TAKING, NEVER_STARTED | N:1 Subjective (or Plan via planId); N:1 GlobalMedicationCatalog (name, medicationCode, isRetired) |
| Allergy | allergyId, substance, reaction (≤191), allergyType, allergyCode, allergyIntoleranceType, allergyVerificationStatus, orderNo | | substance | type: SINGULAR_CHEMICAL, BRAND_MEDICATION, GENERIC_MEDICATION, DRUG_CLASS, RXNORM, NDC, FOOD, ENVIRONMENTAL, CONTACT_MATERIAL, BIOLOGICAL, OTHER; ALLERGY/INTOLERANCE; UNCONFIRMED/CONFIRMED/REFUTED | N:1 Subjective |
| Screening (history) | screeningId, screeningTypeId, administeredDateInt, administeredDatePrecision, status, details, questionnaireType, questionnaireVersion, answers[], administeredThroughIntakeForm, linkedProblemListIds[] | | screeningTypeId | precision YEAR, MONTH_YEAR, DAY_MONTH_YEAR, APPROXIMATE; status PERFORMED/NOT_PERFORMED; questionnaire PHQ9, GAD7, AUDITC, SDOH_HRSN, ADL, WALKING_DIFFICULTY, EXERCISE_DAYS | N:1 Subjective; N:1 ScreeningType; N:M master problems |
| VaccinationOrder (previous vaccination) | vaccinationId, vaccinationTypeId, vaccinationTypeCvxId, administeredDateInt, administeredDatePrecision, timeSinceAdministration, timeSinceAdministrationUnit, details, status, statusReason, primarySource, timingOfAction, patientResponse, orderNo | | vaccinationTypeId | unit DAYS/WEEKS/MONTHS/YEARS; status COMPLETED, ENTERED_IN_ERROR, NOT_DONE; reason PATIENT_REFUSED, MEDICAL_CONTRAINDICATION, VACCINE_ALLERGY, VACCINE_UNAVAILABLE, ALREADY_IMMUNE, PATIENT_ILL, RELIGIOUS_OBJECTION, OUT_OF_STOCK | N:1 Subjective (subjectiveId) or Plan (planId); N:1 VaccinationType {name, cvxCodes[{vaccinationTypeCvxId, cvxCode, display}]} |
| Objective | objectiveId, temperature (°F), heartRate (bpm), respiratoryRate (rpm), spO2 (%), oxygenFlowRateValue (L/min), oxygenConcentrationValue (%), systolic, diastolic (derived), bloodPressureDataAbsentReason, height (in), weight (lb), bodyMassIndex, headCircumferenceValue (in), weightForHeightPercentile, bmiForAgePercentile, headOfcPercentile (server), generalAppearance, physicalExam (legacy), physicalExamGeneral…Psychiatric (16 text), physicalExamBreastsChaperonePresent, physicalExamGenitalRectalChaperonePresent, labResults, imagingResults, otherTests, repeatedVitals (legacy), comments | numbers/text/bool | none | absent reason NOT_PERFORMED, ASKED_DECLINED, ASKED_UNKNOWN, TEMPORARILY_UNKNOWN, UNKNOWN | 1:1 SoapNote |
| BloodPressureReading | bloodPressureReadingId, objectiveId, systolic, diastolic, measuredAt, vitalsSelectionSource, readingSource, orderNo | int, int, datetime, enum | systolic + diastolic | MANUALLY_SELECTED, BY_AI, COMPUTED_BY_RULES, null; readingSource MANUAL | N:1 Objective |
| Resultable (objective vital ranges) | abbr, name, normalLow, normalHigh, warnLow, warnHigh | | | abbr TEMP, HR, RR, SpO2, SBP, DBP, BMI, HT, WT | catalog (`/resultable/objective`) |
| SuggestedQuestion | suggestedQuestionId, visitKind, text, state, type, questionTag, recommendationLevel, reasoning | | text | visitKind SICK/WELL; state NEW (API "ACTIVE"), ASKED, DELETED_BY_USER, DELETED_BY_AI; type QUESTION/PHYSICAL_EXAM; level HIGHEST…LOWEST; tags CSV | N:1 SoapNote |
| MasterList item (×8: allergy, medication, PMH, surgical, family, social, vaccination, screening) + MasterProblemList | `<x>ListId`, same clinical fields as the note row, startDate/endDate (ended = inactive) | | main field | — | N:1 Patient |
| MasterClinicalFields | the 9 no-known flags | bool | — | — | 1:1 Patient |
| SpellingAnnotation | field (`subjective.<key>` / `subjective.<list>.<col>`), word, itemId | | | — | per note |
| VitalTrendPoint | date/dateInt/timestamp, value(s) (sys/dia for BP), soapNoteNumber | | | — | per patient |

### Part B — Assessment & clinical decision support

**Assessment** (one per visit note)
| Field | Type | Req. | Enum / notes | Relation |
|---|---|---|---|---|
| assessmentId | id | yes | | SoapNote 1–1 |
| diagnoses | Diagnosis[] | | legacy type CURRENT ("Diagnoses"); not rendered in current layouts, still validated | Diagnosis |
| diffDiagnoses | Diagnosis[] | | type DIFFERENTIAL | Diagnosis |
| patientProblems | Diagnosis[] | | type PAST and TOBEDECIDED | Diagnosis |
| zCodes | Diagnosis[] | | type ZCODES | Diagnosis |
| diagnosisGroups | DiagnosisGroup[] | | DD groups | DiagnosisGroup |
| comments, overallHealthSummary, patientConsultSummary | text | | patched via `/assessment/:id` | |
| wellVisitSummary | text or JSON string | | well visits | |
| autoConcludePercent | number 0–100 | | AI confidence; ≥90 red fast blink, ≥80 red, ≥70 orange | |
| autoConcludeReasoning, complexityDetails | text | | AI | |
| complexityPercent | number | | AI | |
| patientEducation | text | | shown as progress info card | |

**Diagnosis**
| Field | Type | Req. | Enum / notes | Relation |
|---|---|---|---|---|
| diagnosisId | id | | (alias `patientProblemId` for PL rows) | |
| assessmentId | id | yes | | Assessment |
| name | string | yes | | |
| icd10Code | string | no | billable check on blur | GlobalDiagnosisCatalog |
| type | enum | yes | CURRENT, DIFFERENTIAL, PAST, TOBEDECIDED, ZCODES | |
| action (Action Plan) | enum | no | TREAT, INVESTIGATE, INVESTIGATE_AND_TREAT, CONTINUE_SAME (not in V2), MONITOR (DD only), GENERATE (Z only); model also has RULING_OUT (never offered); null = "No Action" | |
| status (Current Status) | enum | no | ACTIVE, RESOLVED, CHRONIC, IMPROVING, WORSENING, STABLE | |
| diagnosisVerificationStatus | enum | no | UNCONFIRMED, PROVISIONAL, DIFFERENTIAL, CONFIRMED, REFUTED ("Ruled out") | |
| likelihood, risk | number 0–100 | no | % | |
| priority | number | no | | |
| groupNumber | int | no | DD group (1..n) | DiagnosisGroup.orderNo |
| orderNo | int | yes | position in its list | |
| supportingEvidence (Reasoning / Specifics) | text | no | | |
| isBillable | bool/null | | from catalog | |
| globalDiagnosisCatalogId / globalDiagnosisCatalog | id / {name, icd10Code, isBillable} | | catalog link ("Linked to catalog", "retired") | |
| verificationConfidencePercent | number | | set by verification | |
| generationMethodUpdateSource | enum | | "VERIFICATION" when changed by verification | |
| diagnosisFindings | [{ relation: FOR/AGAINST, finding{name} }] | | AI evidence chips | |
| supportedCount, supportedBy[], minLikelihood, maxLikelihood | | | multi-LLM consensus | |
| referenceDetails[] | [{ url, source, … }] | | citations (Part D) | |
| markedDeletedAt, draftUnchecked | | | soft delete / AI draft review | |
| createdAt, updatedAt | datetime | | | |

**DiagnosisGroup**: diagnosisGroupId, assessmentId, orderNo (= DD group number), name (≤191; "Differential group N" =
unnamed), details (≤1000), providerAdded (bool), restored (bool).

**Order ↔ diagnosis link** (on every plan order; Part C owns orders): `diagnoses[]` ordered `{ diagnosisId, name,
icd10Code, orderNo, markedDeletedAt }` (vaccinations: `VaccinationToDiagnosis[]`), `externalDiagnosisName`,
`externalDiagnosisICD10Code`; max 4 links per order in the batch editor (medications unlimited); first link = primary.

**Verification (client entry)**: key = normalised diagnosis name; status (not-verified | verifying | verified | suggested |
unresolved), code, name, isBillable, match (VerificationMatch), chosenByClinician, fromCatalogLink.
**VerificationMatch (server)**: inputName, inputIcd10Code, inputIsBillable, matchedName, matchedIcd10Code, isBillable,
level (1 Certain, 2 Probable), confidencePercent, resolvedBy (cache-lookup, exact-match, boolean-match, lexical-fts,
cosine-similarity, chroma-vector, llm, multi-llm-consensus, multi-llm-recall), agreement {agreed, outOf, panelSize},
madeBillableByAi {fromIcd10Code, fromName, evidence}.

**ClinicalSearchCandidate** (Verify Diagnoses & Codes): diagnosisId, diagnosisName, originalDiagnosis {name, icd10Code},
searchResults[] {_id, description, icd10Code, isBillable, isLLMResult, isVectorCandidate, isExactCodeMatch,
isExactTextMatch, vectorSimilarity, vectorDistance, vectorDistanceMetric, consensusLevel 1–4, supportedCount,
supportedBy[]}.

**PlacementDecision** (assistant memory; Part D): decisionId, chainKey, decision (ADD, KEEP, ADJUST, REMOVE, MOVE,
REVERT), subjectKind (GROUP, DIAGNOSIS), name, icd10Code, fromType / toType (DIFFERENTIAL, PAST, TOBEDECIDED),
groupNumber, diagnosisGroupId, details, priorName, revertible, revertedBy, createdAt. Directive kinds: REMOVE, MOVE,
DISMISS_GROUP, ENSURE_GROUP, CONSIDER_GROUP.

**Note-level coding fields (SoapNote)**: patientType (NEW, ESTABLISHED, REFERRED), complexityLevel (STRAIGHTFORWARD, LOW,
MODERATE, HIGH), complexityReasoning, cptSuggestion, cptCode {code, name, description, type "EM", value, units, selected},
consultationDuration (min), cptCodingMethod (COMPLEXITY, TIME, PREVENTIVE), preConsultInterviewDurationMs,
consultInterviewDurationMs, consultSubType (SICK_VISIT, WELL_VISIT), soapVersion (V1, V2), flowVersion ("V3" = plan
finalize flow), soapNoteType (STANDARD, ORDER_ONLY, CLINICAL).

**CptCodesRecord** (CPT Codes panel): paymentStatus (e.g. PAYMENT_CLEARED → read-only), linkedIcd10Codes[],
cptCodes.selectedCodesDetails[] {code, description, reason, complexity, basedOn (time | complexity), source (manual or a
model id), charges, linkedIcd10Codes[], units, type (em | lab)}, patientType, complexityLevel, consultationDuration.

**InvestigativeFlowchart**: soapNoteId, flowchart (diagram text), recreate flag.
**DiagnosisSearchKeyword**: id, keyword, icd10SerialNos[] (ordered).
**MasterProblem** (patient master ICD-10 list, PHR): problemListId, problemName, icd10Code, action, source (DIFFERENTIAL |
PAST), diagnosisVerificationStatus, startDate, endDate, notes, globalDiagnosisCatalogId.

---

### Part C — Plan — orders, favourites, medications

| Entity | Field | Type | Req | Enum values / notes | Relation |
|---|---|---|---|---|---|
| **Plan** | planId | uuid | ✓ | | 1:1 SoapNote |
| | immediateActions, education, followUp, comments, patientDisposition | text | — | patientDisposition has no input | |
| | medications[], labOrders[], imagingOrders[], procedureOrders[], referralOrders[], vaccinations[] | arrays | — | | child orders |
| **SoapNote (plan-related)** | labOrdersPdfUrl, imagingOrdersPdfUrl, referralOrdersPdfUrl, allOrdersPdfUrl | url | — | cleared when the list changes | |
| | providersInstructions | text (newline list) | — | dictated plan instructions | |
| | providerInstructionMode | enum | — | DEFAULT (Hybrid AI + Provider), PROVIDER_ONLY, AI_ONLY | |
| | soapNoteType | enum | ✓ | STANDARD, ORDER_ONLY, CLINICAL | |
| **Order (common to all types)** | orderNo | int | — | drag order | |
| | diagnoses[] | {diagnosisId, name, icd10Code, orderNo, type} | — | max 4 (meds unlimited); [0] = primary | → Diagnosis |
| | externalDiagnosisName, externalDiagnosisICD10Code | string (ICD ≤20) | — | diagnosis not on this note | |
| | orderableId / orderable | uuid / object | — | set by "Ready" confirmation | → Orderable |
| | orderableValue | {orderableValueId, status, hasPendingReportLink} | — | AWAITING_COLLECTION_OR_RESULT, SAMPLE_COLLECTED, REPORT_UPLOADED, RESULT_RECEIVED | → OrderableValue (result) |
| | serviceInstance | object | — | linked billable service | → ServiceInstance |
| | isNew, draftUnchecked, markedDeletedAt | client/system flags | — | `addendum-temp-…` ids in addendum | |
| **LabOrder** | labOrderId | uuid | ✓ | | → Plan |
| | name | string | ✓ | from catalog search / custom | |
| | labTestCode | string | — | LOINC | |
| | ccsId | string | — | legacy catalog id | |
| | globalLabTestCatalogId / globalLabTestCatalog | uuid / {name, refLabDisplayName, refLabCode, labTestCode} | — | catalog link (needed to favourite) | → LabTestCatalog |
| | details | text | — | | |
| **ImagingOrder** | imagingOrderId, imagingTypeId (✓), imagingType{name}, bodyPart (✓), imagingOrderPurpose, includeUltrasoundIfNeeded, details | | | purpose SCREENING / DIAGNOSTIC (mammography only) | → ImagingType |
| **ProcedureOrder** | procedureOrderId, name (✓), procedureCode (SNOMED), globalProcedureCatalogId, globalProcedureCatalog{name, procedureCode}, details | | | | → ProcedureCatalog |
| **ReferralOrder** | referralOrderId, providerTaxonomyId (✓), providerTaxonomy{name}, referredTo (provider name from directory), details | | | radius filter 5/7/10/15 mi | → ProviderTaxonomy |
| **VaccinationOrder** | vaccinationId, vaccinationTypeId (✓), vaccinationType{name, cvxCodes[]}, vaccinationTypeCvxId, details, VaccinationToDiagnosis[] | | | | → VaccinationType |
| **Medication (plan)** | medicationId, planId | uuid | ✓ | also used for subjective meds (subjectiveId) | → Plan |
| | name | string | ✓ | | |
| | medicationCode | string | — | RxNorm / RXCUI | |
| | globalMedicationCatalogId / globalMedicationCatalog | uuid / {name, medicationCode, isRetired} | — | | → MedicationCatalog |
| | route | enum | — | ORAL, IV, IM, SUBCUTANEOUS, INHALATION, TOPICAL, RECTAL, VAGINAL, SUBLINGUAL, BUCCAL, TRANSDERMAL, NASAL, OPHTHALMIC, OTIC, INTRADERMAL, EPIDURAL, INTRATHECAL, OTHER | |
| | instructions | enum | — | NONE, WITH_MEALS, BEFORE_MEALS, AFTER_MEALS, WITH/BEFORE/AFTER_BREAKFAST, WITH/BEFORE/AFTER_LUNCH, WITH/BEFORE/AFTER_DINNER | |
| | frequency | enum | — | ONCE_DAILY, TWICE_DAILY, THREE_TIMES_DAILY, FOUR_TIMES_DAILY, EVERY_OTHER_DAY, WEEKLY, TWICE_WEEKLY, MONTHLY, AS_NEEDED, STAT, SCHEDULED (=Custom) | |
| | timingFrequency, timingPeriod | number >0 | cond. | required for Custom; all-or-none for As Needed | |
| | timingPeriodUnit | enum | cond. | s, min, h, d, wk, mo, a | |
| | doseQuantityValue / doseQuantityUnit | number / enum | — | units: AMPULE, APPLICATOR, APPLICATORFUL, BAG, BAR, BEAD, BLISTER, BLOCK, BOLUS, BOTTLE, BOX, CANISTER, CAPLET, CAPSULE, CARTON, CARTRIDGE, CASE, CASSETTE, CONTAINER, CYLINDER, DEVICE, DISK, DOSE_PACK, DROP, DUAL_PACK, EACH, FILM, FLUID_OUNCE, FRENCH, GALLON, GRAM, IMPLANT, INHALATION, INHALER, INHALER_REFILL, INSERT, INTRAVENOUS_BAG, KILOGRAM, KIT, LANCET, LITER, LOZENGE, MILLIEQUIVALENT, MILLIGRAM, MILLILITER, MILLIMETER, NEBULE, NEEDLE_FREE_INJECTION, OCULAR_SYSTEM, OUNCE, PACKAGE, PACKET, PAD, PAPER, PATCH, PEN_NEEDLE, PINT, POUCH, POUND, PRE_FILLED_PEN_SYRINGE, PUFF, PUMP, QUART, RING, SACHET, SCOOPFUL, SPONGE, SPRAY, STICK, STRIP, SUPPOSITORY, SWAB, SYRINGE, TABLESPOON, TABLET, TABMINDER, TAMPON, TEASPOON, TRAY, TROCHE, TUBE, UNSPECIFIED, VIAL, WAFER | |
| | lengthValue / lengthUnit | number / enum | — | DAYS, WEEKS, MONTHS, YEARS, CONTINUE | |
| | medicationCategory | enum | — | CARDIOLOGY … ANESTHESIOLOGY, OTHER (25 values, see Medications) | |
| | isDAW | bool | — | false = SP | |
| | ndc, notes | string | — | | |
| | dispenseQuantityValue, dispenseQuantityUnit, expectedSupplyDays, dispenseRefills | number / enum | — | auto-calculated; unit = dose unit | |
| | medicationRequestStatus | enum | — | ACTIVE, ON_HOLD, CANCELLED, COMPLETED, ENTERED_IN_ERROR, STOPPED, DRAFT, UNKNOWN (system) | |
| | medicationRequestIntent | enum | — | PROPOSAL, PLAN, ORDER, ORIGINAL_ORDER, REFLEX_ORDER, FILLER_ORDER, INSTANCE_ORDER, OPTION (system) | |
| | reportedBoolean | bool | — | patient reported (system) | |
| | safetyStatus / reasonForUnsafety | enum / text | — | SAFE, CONSIDERATION, WARNING, ERROR (AI) | |
| | medType | enum | — | CONTROLLED, UNCONTROLLED | |
| | source | enum | — | ENTERED, PRESCRIBED | |
| | timingOfAction | enum | — | IMMEDIATE, WITHIN_1_HOUR, WITHIN_2_TO_3_HOURS, SAME_DAY, NEXT_DAY, WITHIN_3_DAYS, WITHIN_1_WEEK, WITHIN_2_WEEKS, WITHIN_1_MONTH, PRN, SCHEDULED, DEFERRED, NOT_APPLICABLE | |
| | eRxVendorPrescriptionId, eRxVendorMedicationName | string | — | external e-Rx ids | → external e-Rx |
| | eRxVendorStatus | enum | — | ACTIVE, CURRENT_MEDICATION, DISCONTINUED, ARCHIVED, QUEUED, CANCELED | |
| | syncMedicationStatus | enum | — | DEFAULT, NOT_SYNCED, SYNCED, ALLOW_WITHOUT_SYNC | |
| | adherence (subjective/master) | enum | — | TAKING_AS_DIRECTED, NOT_TAKING_AS_DIRECTED, PARTIALLY_TAKEN, DOSE_MISSED, STOPPED_TAKING, NEVER_STARTED | |
| **Orderable** | orderableId, name, abbr, orderableType (LAB, IMAGING, PROCEDURE, VACCINATION, VITAL), labTestCode, globalLabTestCatalogId, procedureCode, resultables[], specimenTypes[] | | name ✓, type ✓ | | clinic catalog of performable tests |
| **LabTestCatalog (custom entry)** | globalLabTestCatalogId, name (✓), labTestCode (LOINC ✓), abbr, source (ccs, custom), status (PENDING_REVIEW, APPROVED), resultables[] | | | superadmin approval | |
| **CommonLabOrderGroup** | name, items[{globalLabTestCatalogId, globalLabTestCatalog}] | | | | settings-managed |
| **Favorite<Type>** | favoriteMedicationId / favoriteLabOrderId / favoriteImagingOrderId / favoriteProcedureOrderId / favoriteReferralOrderId / favoriteVaccinationId / favoriteDiagnosisId + the type's payload fields (see Favourites) + createdByName, isOwn, owning doctor | | name/type ✓ | diagnosis favourites have type DIFFERENTIAL / PAST / ZCODES | per provider |
| **FavoriteSet** | favoriteSetId, name (✓), diagnosisIds[], labOrderIds[], medicationIds[], imagingOrderIds[], procedureOrderIds[], referralOrderIds[], vaccinationIds[], createdByName, isOwn | | ≥1 item | | → favourites |
| **Screening (visit)** | screeningId, subjectiveId, screeningTypeId, screeningType{name}, details, orderNo, administeredDateInt, administeredDatePrecision (YEAR, MONTH_YEAR, DAY_MONTH_YEAR, APPROXIMATE), status (PERFORMED, NOT_PERFORMED), questionnaireType (PHQ9, GAD7, AUDITC, SDOH_HRSN, ADL, WALKING_DIFFICULTY, EXERCISE_DAYS), answers[], results[] | | | linked problems via `/screening/:id/linked-problems` | → Subjective |
| **ProviderDirectoryResult** | providerName, NPI, address, taxonomy | | | from national provider directory search | |
| **E-Rx encounter sync result** | summary{encounterCreated, encounterAlreadyExists, encounterUpdated, allergiesCreated, allergiesCreatedNames[], allergiesErrorNames[]}, stats{processed, deleted, notSynced} | | | | |

### Part D — AI, voice and the guided step flow

| Entity | Field | Type | Req | Enum / notes | Relation |
|---|---|---|---|---|---|
| SoapNote (part-D fields) | soapNoteId, soapNoteNumber | uuid, int | ✓ | | Appointment, Patient, Doctor (User) |
| | soapNoteType | enum | ✓ | STANDARD, ORDER_ONLY, CLINICAL | |
| | consultSubType | enum | | SICK_VISIT (default), WELL_VISIT | |
| | soapNoteState | enum | ✓ | 12 states (see top) | |
| | flowVersion | string | | "V3" = plan-finalize flow | |
| | isReissue, inPerson | bool | | order-note re-issue; in-person (no video) | |
| | preConsultDialog, consultDialog | text | | newline-separated utterances | |
| | providersInstructions | text | | newline-separated | |
| | providerInstructionMode | enum | | DEFAULT (Hybrid AI+Provider), PROVIDER_ONLY, AI_ONLY | |
| | preConsultInterviewDurationMs, consultInterviewDurationMs | int ms | | interview timer | |
| | includeScreening | bool | | default true | |
| | hpiMode | enum | | SINGLE_FIELD or multi-field | |
| | activeDraftSection | enum | | SO, ASSESSMENT, PLAN, SOP | Draft |
| | soapNarration | json | | narration outline | |
| | soapPdfUrl, visitSummaryPdfUrl, lab/imaging/referral/allOrdersPdfUrl | url | | generated documents | |
| | isShortCitationsGenerated | bool | | | |
| | activeAddendumUserId | uuid | | addendum lock (workflow) | User |
| Assessment (part-D fields) | autoConcludePercent, complexityPercent | int 0–100 | | gauge | SoapNote |
| | autoConcludeReasoning | text | | | |
| | complexityDetails | json | | elements[{key (e.g. PROBLEMS_ADDRESSED), title, topTip, subDimensions[{title, status done/partial/missing, action}]}] | |
| | patientConsultSummary, patientEducation, overallHealthSummary | text | | progress info cards | |
| | diffDiagnoses[], patientProblems[], zCodes[], diagnosisGroups[] | arrays | | type DIFFERENTIAL/PAST/TOBEDECIDED; groupNumber, orderNo; supportedCount/supportedBy (multi-LLM) | Diagnosis (Part B) |
| DialogEntry (client) | words[] | {content, confidence 0–1/null, isRefined, originalContent, correctedContent?, resultID, index} | | | Transcript |
| DialogString (event) | isComplete | bool | ✓ | | |
| | dialog | string[] | ✓ | one line per utterance | |
| SuggestedQuestion | suggestedQuestionId | uuid | ✓ | | SoapNote |
| | visitKind | enum | | SICK, WELL | |
| | text | string | ✓ | | |
| | state | enum | ✓ | NEW (sent as ACTIVE), ASKED, DELETED_BY_USER, DELETED_BY_AI | |
| | type | enum | ✓ | QUESTION / PHYSICAL_EXAM (client: question / physical_exam) | |
| | questionTag | csv | | body systems (16) and topics (10) + "Billable Specificity" | |
| | recommendationLevel | enum | | High Priority, Medium Priority, Low Priority, Urgent, Recommended | |
| | reasoning | text | | "Why this question" | |
| PlacementDecision | decisionId | uuid | ✓ | | SoapNote |
| | decision | enum | ✓ | ADD, KEEP, ADJUST, REMOVE, MOVE, REVERT | |
| | subjectKind | enum | ✓ | DIAGNOSIS, GROUP | |
| | name, icd10Code, globalDiagnosisCatalogId | string | name ✓ | | Diagnosis catalog |
| | fromType, toType | enum | | DIFFERENTIAL, PAST, TOBEDECIDED | |
| | groupNumber, diagnosisGroupId, details, priorName, priorDetails | | | groups | DiagnosisGroup |
| | chainKey, createdAt, revertedBy{createdAt}, revertible | | ✓ | in-force = latest non-reverted per chain | |
| PlacementDecisionsResponse | log[], effective[] (directives), addedDiagnosis? | | | | |
| AssessmentDirective (client/server) | action | enum | ✓ | REMOVE, MOVE, DISMISS_GROUP, ENSURE_GROUP, CONSIDER_GROUP | applied to every AI assessment |
| | diagnosisName, icd10Code, fromType, toType, groupNumber, groupName, groupDetails, groupId, groupMembers[], groupMemberCodes[] | | | | |
| DiagnosisGroup | diagnosisGroupId, orderNo, name, details, providerAdded, restored | | | local ids "local-n" until saved | Assessment |
| Draft | soapNoteId, section, startedByUserId, uncheckedKeys[] | | ✓ | keys `<list>:<id>` or `field:<path>` | SoapNote, User |
| DraftSelection (writes) | uncheckedKeys[] / cleared bool / rewindToConsultInterview | | | | |
| AiSettings (client, in memory) | llmModel | enum | | BASIC, FAST, INTERMEDIATE1–3, ADVANCED, ADVANCED2–3, FUSION (+ internal CITATIONS, DIAGNOSIS_SEARCH); default INTERMEDIATE2 | |
| | isReasoning, autoQuestions, autoAssessment, autoVerification, includeFindingsForDiagnosis, includeScreening, useNewTranscriber | bool | | defaults off, off, off, on, off, on, on | |
| | questionMode | enum | | minimal, more, reasoned (minimal/reasoned used) | |
| GenerationRequest S/O | preConsultDialog, consultDialog, suggestedQuestions, includeSO, includeA, includeQuestions, includePlan, includeProvidersInstructions, llmModel, isReasoning, includeFindingsForDiagnosis, includeScreening, wellDuringSick, zCodesOnly, assessmentDirectives[] | | | | `update-soa-questions` |
| GenerationResponse S/O | soapNote, suggestedQuestions[], diagnosisSearchResults[], billableUpgrades[] | | | | |
| QuestionsRequest | preConsultDialog, consultDialog, suggestedQuestions, llmModel, isPhysicalExam, questionMode, wellDuringSick, nonBillableDiagnoses[{name, icd10Code}], afterPreconsult | | | | `get-questions` |
| MultiLLMRequest / Response | dialog, llmModel, isReasoning, includeFindingsForDiagnosis, targetStateConsultMultiLlmAssessment / soapNote, llmResponses{model: diagnoses[]} | | | | |
| PlanRequest | llmModel, providersInstructions, providerInstructionMode | | | | `generate-plan` |
| StreamEvent (SSE) | phase | enum | ✓ | llm-done, complete, error | payload / message |
| MeetingLink | inPerson, patientJoinUrl, meetingStatus | | | | `patient-meeting-link` |
| TranscriptionUsage | operationKey, entityType (SOAP_NOTE, WORK_NOTE), entityId | | | operation keys listed above | |
| TelehealthMessage | type | enum | | …_WINDOW_READY, INIT_AUTH, INIT_AUTH_ACK, TELEHEALTH_TIMER_TICK, TELEHEALTH_PARTICIPANT_COUNT, TELEHEALTH_TRANSCRIPTION_STATUS, TELEHEALTH_MEETING_STATE, audio stream messages | |
| SpellingAnnotation | id, field, itemId?, word, suggestions[], status (flagged, ignored) | | | | |
| ReferenceDetail / RelevantSentence | description/sentence, source/reference, url | | | trusted-domain filter | Citation |
| CitationSource | number, url, displayName, group title | | | | |
| MasterImportItem | key (prefix per list, *_flag_ for "No known"), label, value, checked, type "subjective", index | | | | Master lists |
| MultiLLMComplexityResult | combinedResults[{isPrimary, complexity level, reasoning, CPT suggestions}], individual results per model | | | | Part B |

## Reusable elements

These are the generic pieces this module needs. The six the brief names come first, followed by the NEW elements
proposed in the parts.

### 1. Multi-section document editor with section nav and autosave — **NEW: sectionedDocumentEditor**
- **Purpose:** edit one long structured record (a clinical note, a care plan, an inspection report) as sections:
  tabs for the major parts, scroll-spy chips for sections, cards of fields and lists, and an optional live preview
  pane beside it.
- **Key props:**
  - `sections[]` {id, label, icon, group (tab), required, hasContent(), readOnly};
  - `mode` (edit | review | readOnly);
  - `preview` (component, sync on focus);
  - `autosave` {debounceMs (3000), saveOnBlur, patch(key, value)};
  - `splitter` {defaultPercent, remember};
  - `toolbar` actions;
  - `draft` (AI draft overlay).
- **Variants:**
  - tabs + chips, or one long scroll ("View all");
  - with or without the preview pane;
  - compact (phone: chips become a select, the preview becomes a sheet).
- **States:** loading skeleton; saving / saved / error per field and globally ("Saved · 2 s ago", retry); read-only
  (summary rendering); locked by another user; empty section ("No … added").
- **A11y:** tabs follow the `tablist` pattern; chips are an in-page nav landmark with `aria-current`; the live preview
  is `aria-hidden` or labelled as a duplicate; the save status sits in an `aria-live=polite` region; the splitter is
  keyboard-resizable (`role=separator`, arrow keys).
- **Reuse:** care plans, discharge summaries, an inspection checklist (FOUNDRY), any long admin form.

### 2. Coded-term multi-select with chips — **NEW: codedTermPicker**
- **Purpose:** search a terminology (ICD-10, CPT, LOINC, RxNorm, CVX, taxonomies), pick one or many, and show them as
  chips with code + name and status (billable, verified).
- **Key props:**
  - `source` (search fn, min 2 chars, paging);
  - `columns` (Code | Name | Billable);
  - `multiple`, `max` (e.g. 4 diagnoses per order);
  - `favorites`, `recent`;
  - `typeStep` (an optional "choose type" first step: Differential / Problem List / Z-Code);
  - `chipTone` (verified / unverified / non-billable);
  - `onReplace` (suggested better code).
- **Variants:**
  - inline autocomplete;
  - two-step dialog (type → search);
  - chips only (read-only).
- **States:** "Type at least 2 characters to search."; loading; no results; results ranked with exact-code and
  prefix matches first (the reference app ranks poorly: "hypert" listed tonsil hypertrophy before hypertension);
  disabled; error.
- **A11y:** combobox pattern (`aria-expanded`, `aria-activedescendant`); chips are buttons with a remove label "Remove
  E11.9 Type 2 diabetes…"; billable status as text, not colour only.
- **Reuse:** diagnosis and procedure coding, lab test pickers, allergy and medication coding, any tag picker with codes.

### 3. AI suggestion panel with accept / reject and undo — **NEW: aiSuggestionReview**
- **Purpose:** show AI-proposed items (diagnoses, orders, medications, questions, code replacements, drafted
  fields) with reasoning and confidence; the user keeps, rejects, adjusts or replaces each, then applies.
- **Key props:**
  - `items[]` {id, kind, title, code, reasoning, confidence/likelihood/risk, sources[], status};
  - `actions` (keep, reject, adjust, replace, move-to-list);
  - `bulk` (keep all / clear all);
  - `undo` {windowMs (10000), stack};
  - `blocking` (items that must be decided before finalize: "To Be Decided");
  - `attestation` (e.g. controlled substances).
- **Variants:**
  - inline ticks on fields (draft mode);
  - a side panel list;
  - a dialog (e.g. Verify Diagnoses & Codes);
  - a "to be decided" bar.
- **States:** generating (streamed progress); ready; partially decided (counter); applied; failed with retry; stale
  (the source changed).
- **A11y:** each item is a group with its decision as a radio group or toggle buttons; the undo toast is
  `role=status` with a focusable Undo; reasoning is reachable by keyboard, not hover-only.
- **Reuse:** any AI-assisted form (listing descriptions, auto-categorisation, data import mapping).

### 4. Voice dictation control — **NEW: voiceCapture**
- **Purpose:** record and transcribe speech (interview, dictation into one field), with live text, a speaker split
  and a language choice.
- **Key props:**
  - `mode` (ambient interview | field dictation);
  - `language`;
  - `engine` (selectable, generic);
  - `onTranscript` (partial/final);
  - `target` (the field to insert into);
  - `timer` (elapsed, persisted);
  - `permissions` (mic, camera for telehealth).
- **Variants:**
  - dock bar (mic, camera, transcript toggle, language, engine version, refresh, timer);
  - an inline mic button on a textarea;
  - a full transcript panel.
- **States:** idle; requesting permission; denied (how to enable); connecting; recording (level meter); paused;
  reconnecting; processing; error. The reference app shows "BACKEND / AWS / REC" status dots.
- **A11y:** the mic is a toggle button with `aria-pressed` and a text state; a live region announces
  "Recording started/stopped"; there is a keyboard shortcut; transcript text is selectable.
- **Reuse:** support notes, voice search, any field dictation.

### 5. Favourites / quick-pick overlay — **NEW: quickPickOverlay**
- **Purpose:** pick frequently used items (diagnoses, labs, imaging, procedures, referrals, medications, vaccinations)
  and favourite sets. Items can be your own or shared by other providers.
- **Key props:**
  - `kind`;
  - `items[]` {label, details (route, frequency, instruction, category…), owner};
  - `ownerFilter` (observed "5 of 8 providers ▾");
  - `sets` (groups);
  - `onAdd(item | set)`;
  - `onSaveCurrent` ("Add current item to favorites");
  - `onAddGroup` ("Add group").
- **Variants:** popover beside a section header; a side sheet; a chooser step (type → favourites).
- **States:** empty ("No favourites yet" + how to add); loading; filtered empty; item already in the note
  (check_circle).
- **A11y:** a listbox with multi-select; owner shown as text; the star toggle has `aria-pressed`.
- **Reuse:** saved searches, templates, quick replies (`thread`), product bundles (ShopCart).

### 6. Order basket — **NEW: orderBasket**
- **Purpose:** collect the plan's orders (labs, imaging, procedures, referrals, medications, vaccinations) per
  diagnosis or unlinked, show readiness, and confirm them together.
- **Key props:**
  - `groups` (by diagnosis + "Unlinked Orders");
  - `items[]` {type, name, code, status (Awaiting, Ready…), diagnoses[] (max 4), timing, priority};
  - `actions` (link diagnoses, ready/confirm, PDF, delete);
  - `bulk` (bulk delete, link all / unlinked with AI);
  - `safety` (medication-safety banner).
- **Variants:** grouped (A&P) or flat (Plan); a review dialog ("Orders confirmation"); read-only summary.
- **States:** empty per type; unlinked warning; not-ready vs ready; e-Rx sync statuses (not synced, synced,
  error); safety: "Medications look safe" / warnings.
- **A11y:** grouped lists with headings and counts; status as text; drag-reorder with keyboard alternatives.
- **Reuse:** a cart with line-item validation (ShopCart), a booking with add-ons.

### Other NEW elements proposed (see the parts for detail)
- Shell part:
  - **patientBanner**: identity + badges + vitals chips + actions;
  - **vitalChipStrip**: value, unit, trend and range tone; click shows the trend;
  - **stepHost** + compact `steps`;
  - **dockBar**: bottom docks for gauge, recorder and timer;
  - **sectionNavPills**;
  - **resizableSplit**;
  - **dragDeleteZone**;
  - **chartSummaryCard**;
  - **splitButtonMenu**;
  - **documentPreview**;
  - **pdfViewer** / **pdfViewerDialog**;
  - **aiActionButton**.
- Part A: recordGrid, triStateCheck, examSystemList, vitalTile, precisionDateInput, dosageFrequencyInput,
  codeMatchPicker, importPicker, exportReview, aiExclusionsBanner, suggestionChecklist, keepToggle, spellCheckPopover,
  aiProgressOverlay.
- Part B: verification badge with hover card, progress-ring button, undo toast stack, hover menu button, ordered
  checklist, validation summary dialog, diagram viewer.
- Part C: recordCardList, problemOrientedPlan, linkMatrix, quickPickChecklist, searchPickerDialog, drugPicker,
  dosingSchedule, safetyIndicator + aiCheckStatusBar, attestationReview, codeReconciliationDialog, orderBasketReview,
  embeddedPartnerFrame.
- Part D: live transcript, AI job progress, decision log with undo toasts, AI draft review bar, model picker, choice
  dialog, model comparison grid, citations with a sources list.

### Part A — Subjective & Objective

| Element | Kit / NEW | Purpose | Key props | Variants / states | a11y | Reuse |
|---|---|---|---|---|---|---|
| **recordGrid** | NEW | Config-driven editable list of child records with per-row autosave (create when required fields complete, patch on commit, delete with confirm, drag order) | `columns[]` (type, required(fn), showCondition, disabled(fn), options/optionsKey/resolveOptions, maxLength, colSpan), `crud` adapter (create/update/delete/reorder/createPayload), `headerActions[]` (button/checkbox/select), `rowActions[]`, `rowToggle` (pin), `negationFlag` (No known…), `blockAdd`/`blockSave` messages, `layout` cards/table, `freezeColumns`, `bulkDelete`, `softDelete`, `draftSelection`, `emptyMessage` | cards (12-col grid, title+code chip+subtitle+ellipsis), table; loading, empty, saving row, blocked, conflict, read-only, draft (keep column), bulk-delete mode, filtered-empty | each row a group with label; required markers; keyboard add/save; confirm dialogs focus-trapped; status of row save announced | every history list, med lists, orders, diagnoses, PHR master lists, BP readings, any child collection in any app (line items, guests, rooms) |
| **sectionNav** | NEW (shell) | Sticky scroll-spy rail of a long form's sections with has-data / no-known / empty dots | `sections[{id,label,hasData,visible}]`, `onSelect` | compact chips, vertical rail | `nav` landmark, current section `aria-current` | any long form or document editor |
| **triStateCheck** | NEW | Yes / No / Unknown checkbox with labelled state and cycling | `value` true/false/null, `labels` (Reported/Denied/---), `onChange` | inline, header (bulk) | role=checkbox + aria-checked="mixed"; Space cycles; label text says the state | ROS, questionnaires, checklists, feature audits |
| **examSystemList** | NEW | One row per body system: textarea, quick "normal" template, clear, chaperone flag, keep toggle; "all normal" fill-empty | `systems[{key,label,placeholder,normalTemplate(gender)}]`, `chaperoneFor[]` | read-only, draft | textareas labelled by system; buttons with titles | physical exam, inspection checklists |
| **vitalTile / vitalsPanel** | NEW | Numeric vital with unit, range-tone icon (critical/warning/normal from a range table), derived/auto badge, link to trend | `value`, `unit`, `range{normalLow,normalHigh,warnLow,warnHigh}`, `derived`, `onTrend` | editable, auto (read-only), pediatric extras | tone not by colour only (add text/icon), units read with value | intake forms, monitoring dashboards, RPM |
| **precisionDateInput** | NEW | Date with a precision selector (year / month-year / day-month-year / approximate) | `value`, `precision`, `min/max` | — | precision select labelled | histories, vaccinations, life events |
| **dosageFrequencyInput** | NEW | Frequency preset + custom timing (n per period unit) with validation messages | `frequency`, `timing{frequency,period,unit}` | preset, as-needed, stat, custom | grouped fieldset with legend | medications (subjective + plan), care tasks, reminders |
| **catalogLookupDialog** | NEW (+ kit `combobox`) | Search a coded catalog in a dialog and link the row (linked / retired indicators) | `url`, `title`, `searchPlaceholder`, `multi`, `linkedKey` | linked, retired, multi-pick on add | dialog focus trap, results as listbox | medications, occupations, industries, any coded field |
| **codeMatchPicker** | NEW | For each free-text term, show candidate codes with match evidence (exact code/type/name, score) and pick or keep original; confirm replacements | `terms[]`, `candidates[]`, `autoPickPerfect`, `columns` | per-term accordion, paging "View More" | radio semantics per term | allergy/medication/diagnosis code verification, address validation |
| **importPicker** | NEW | Choose items from a source list to copy in; duplicates disabled with reason; select-all; count on button | `items[]`, `duplicateKeys`, `disabledReason`, `grouped` | single section, grouped (multi-section) | checkbox list with group headings | master-list import, "copy from last visit", templates |
| **exportReview (diffRow)** | NEW | Review items to push to a master record: per-field old → new, update/reactivate/exists labels, tabs to view target list | `items[]`, `fieldMappings[]`, `targetList` | update, reactivate, disabled | changed values announced as "old, new" | PHR sync, CRM sync, any merge preview |
| **aiExclusionsBanner** | NEW | Collapsible list of items the AI suggests excluding, with reasons and one-click include | `items[{label,reason,section}]`, `onInclude` | collapsed/expanded, empty hidden | expandable region, buttons per item | AI-assisted exports, AI cleanup suggestions |
| **suggestionChecklist** | NEW | Ranked AI suggestions (questions, exam steps) with tags, reason tooltip, done / dismiss / undo / remove, persisted per item | `items[{id,text,tags,level,reason,state}]`, `onState` | questions, exam suggestions, both | each card a button + separate icon buttons with labels; reason available as text, not only tooltip | interview assistants, onboarding checklists |
| **keepToggle** | NEW | Keep/clear pill for reviewing an AI draft at field and group level (tri-state for groups) | `checked`, `indeterminate`, `label` | field, group | checkbox semantics; tooltip text duplicated in label | any AI-draft review screen |
| **spellCheckPopover** | NEW | Anchored suggestion popover for a misspelled word in the focused input | `word`, `suggestions[]`, `loading`, `onApply`, `onIgnore` | inline, preview-click | popover labelled "Spelling suggestions for <word>"; keyboard selectable | any rich text/clinical text form |
| **aiProgressOverlay** | NEW (shared with forks B–D) | Modal progress for an AI call with estimated time, cancel, success/close callbacks | `loadingText`, `estimateMs`, `onCancel` | default, diagnoses style | `aria-live` status, focus to cancel | every AI action |
| Vital trend card | kit `chart` + `tabs` + `facts` in `dialog` | Line chart of a vital with ranges, current vs previous | `vitalKey`, `series`, `ranges`, `range` 7d/30d/90d | dialog, inline, wide | accessible table alternative (kit) | PHR vitals, RPM, dashboards |
| Section cards | kit `card` / `accordion` | Titled section with icon and header actions | `title`, `icon`, `actions` | collapsible | heading levels | all forms |
| Text fields, selects, dates | kit `field` (`autoGrow` long text variant) | | | | | |
| Confirm dialogs | kit `dialog` | destructive confirmations ("Delete Confirmation", "No BP Recorded", "Set All to Denied"…) | | | | |

### Part B — Assessment & clinical decision support

- **NEW codedTermPicker** (coded-term multi-select with chips — ICD-10, also LOINC, CPT, drugs): *purpose* pick one or
  many coded terms from a terminology, show them as chips with code + display + status. *Props*: `terminology`
  (search endpoint, min chars, Z-code filter), `multiple`, `value[]`, `statusOf(code)` (billable / not billable /
  unknown / retired), `linkedCatalogId`, `verification` (badge model below), `allowFreeText`, `currentItem` (for replace
  mode), `columns` for the result table, `favourites` source. *Variants*: inline combobox; search-in-dialog (980 px table
  with Billable column); chip list (read-only/editable, reorderable with "Primary/Second/…" labels and max count).
  *States*: typing hint (<2 chars), loading, empty ("No matches found."), error ("Search is unavailable right now"),
  selected, disabled. *A11y*: combobox/listbox roles, ↑/↓/Enter/Esc, announce result count, chip remove buttons with
  labels, colour never the only billable signal (add text "Billable"/"Not billable"). *Reuse*: diagnoses, problem list,
  order ↔ diagnosis links, lab LOINC, UCUM units, CPT, allergies, medications.
- **NEW aiSuggestionReview** (AI suggestion panel with accept/reject and undo): *purpose* present AI-proposed changes
  (code replacements, relinks, plan items) item by item with confidence and provenance; accept, keep, choose alternative,
  bulk accept; undo after apply. *Props*: `items[{ current, proposed, alternatives[], confidence, provenance (how it
  matched, model agreement x/y), billable }]`, `autoSelectRule`, `legend` (consensus levels / similarity bands),
  `onApply`, `undoWindowMs`. *Variants*: dialog (review all), inline row badge + popover (single), gate (must review before
  continuing: "Back" / "Continue anyway"). *States*: loading with estimated progress, partial failure per item, applied,
  undone. *A11y*: radio-group per item, diff text read as "current X, suggested Y", focus returns to the row. *Reuse*:
  ICD-10 verification, medication code verification, lab candidate matching, order relinking, master-list export
  suggestions.
- **NEW verificationBadge + hoverCard**: status pill (verifying/verified/suggested/unresolved/not verified; non-billable
  override) with icon, label = code when verified, rich hover card (code chip, name, previous name, mechanism, warnings,
  hint), click actions (review / choose billable). Locked state with reason. Reuse: any AI-checked value (drug codes,
  allergies).
- **NEW progressRingButton**: 28 px ring showing background-job progress or the outstanding count; tooltips per state;
  click = run now. Reuse: sync status, background checks.
- **NEW undoToastStack**: up to 4 stacked toasts "Deleted “X”. Undo?" with 8–10 s timers, deferred commit, flush on
  unload/finalise. Reuse: every soft delete.
- **NEW hoverMenuButton**: menu button with hover intent, keyboard, variants primary/secondary/bar, item icons and
  disabled states.
- **NEW sectionNavPills**: sticky pill row that scroll-spies sections, shows content/empty dots, hides sections by
  context (well visit).
- **NEW groupSegmentedControl**: numbered groups with optional names and "+ new group".
- **NEW orderedChecklist**: drag-to-order checklist with an "external" free-entry row (linked diagnoses per order).
- **NEW diffList**: before → after rows (replacement confirm, suggestion compare).
- **NEW validationSummaryDialog**: grouped blocking issues with item location ("section") and jump-to.
- **NEW aiProgressOverlay**: modal progress for long AI calls (label, estimated duration, cancel, info cards, retry on
  error).
- **NEW diagnosisCard**: compact clinical card (name, code chip, verification badge, likelihood/risk columns + bar,
  evidence chips, placement arrows, tint by group).
- **NEW codeHeroHeader / aiRecommendationCard / consensusResultPicker / selectableCodeCard**: E/M coding UI pieces (big
  current code + linked chips; AI recommendation with reasoning and recompute; multi-model vote picker; selectable code
  card with units and price).
- **NEW diagramViewer**: render diagram text with pan/zoom, regenerate, view/copy source, loading counter.
- **NEW bulkSelectionBar** and **dragToDeleteZone**: multi-select delete mode with count + confirm; drag rows/groups to a
  trash zone with undo.
- **NEW codeLinkDialog**: suggested terminology codes + "search all codes" + "No code".
- Kit elements used: `tabs`, `dialog`, `accordion`, `dataTable` (cards), `card`, `field`, `choice`, `combobox`,
  `multiple`, `status`, `meter`, `emptyState`, `facts`.

---

### Part C — Plan — orders, favourites, medications

| Element | Purpose | Key props | Variants / states | a11y | Reuse |
|---|---|---|---|---|---|
| **NEW `recordCardList`** (order basket list) | Config-driven list of typed records as cards with inline grid edit | `config` (columns: text, number, select, lookup-dialog, autocomplete, length, status-badge, expandable-text, checkbox; required/disabled/showCondition fns; blockSaveCondition), `items`, header buttons, add menu, row actions, `rowFilter`, draft mode | flat / grouped; read-only rows; inactive rows; drag reorder; drag-to-delete with undo; bulk-select; empty text | keyboard add/remove, row focus-blink, ARIA for status pills | every clinical list (orders, meds, histories, PHR lists) |
| **NEW `problemOrientedPlan`** | Plan items grouped under the diagnosis they are linked to, plus an "unlinked" bucket | groups, item types, link resolver, move confirmation | collapsed/expanded groups; empty-group hint | landmarks per group | care plans, problem lists |
| **NEW `linkMatrix`** | Batch link items (rows) to targets (columns) with ranks | rows, columns (paged, bucketed), max links per row, external columns | drag-fill, link-all/clear-all, reorder ranks | `aria-pressed` per cell, read-out line | order↔diagnosis, staff↔roles, tests↔panels |
| **NEW `quickPickOverlay`** (favourites) | Anchored searchable list of saved templates with owner filter and "save current" | item renderer per type, owner filter, sets tab | toggle mode / add mode; empty/no-match/loading | Esc closes, focus return | order entry, note templates, smart phrases |
| **NEW `quickPickChecklist`** (common orders) | Grouped, searchable, paged multi-select that writes immediately | groups, selected ids, onToggle | requisition-like columns | checkbox semantics | panels, protocols |
| **NEW `searchPickerDialog`** | Catalog search with keyboard-navigable result table, current-item card, empty-state action | columns, `searchFn`, min length, debounce, `emptyAction` | loading/hint/empty/error | ↑↓ Enter | any catalog lookup (labs, procedures, ICD-10) |
| **NEW `drugPicker`** | Drug → form → strength cascade with multi-pick chips | search fn, existing codes, single/multi | best-match star, disabled existing | chip list labelled | prescribing, med history, allergies |
| **NEW `dosingSchedule`** | Frequency preset or custom rate (n per period unit) with derived dispense quantity / supply days and validation | frequency, timing, dose, duration | preset, PRN, STAT, custom | grouped fieldset | prescriptions, care tasks, recurring schedules |
| **NEW `safetyIndicator`** + **`aiCheckStatusBar`** | Per-row severity marker + module-level phase bar (scheduled/checking/clear/findings/failed) with re-run, review, regenerate | severity, reason, counts, phase | error/warning/consideration | `aria-live` polite | interaction checks, claim scrubbing, coding QA |
| **NEW `attestationReview`** | Bulk acknowledge findings with mandatory justification | items, required comment, max length | select all / partial | errors announced | safety overrides, audit sign-offs |
| **NEW `codeReconciliationDialog`** | Per item keep original vs choose a coded candidate (with match tags / consensus) | items, candidates, load more | expand/collapse all | radio groups | diagnosis, medication, lab code verification |
| **NEW `orderBasketReview`** | Map requested items to fulfillable catalog items, create-new inline, confirm all | orders, catalog select, lock reasons | ready / not ready / reading added / service linked | table semantics | lab readiness, referrals routing, supply orders |
| **NEW `embeddedPartnerFrame`** | Token-authenticated third-party iframe with local-context popovers and refresh-on-close | src builder, token fetch, side panels | loading token / error / ready | title on iframe | e-Rx, telehealth, payer portals |
| **NEW `pdfViewer`** | Tabbed generated-PDF viewer with regenerate, download, email | docs per tab, generate fn, email fn | not generated / no data / ready | download link text | visit summaries, orders, letters |
| **NEW `voiceDictation`** (see Part D) | Dictation into a field with mode select | mode, usage tag | v1/v2 engines; disabled during calls | live region | plan instructions, HPI |
| `status` (kit) | order status / safety / sync pills | tone, icon | pill, dot | text + icon | everywhere |
| `dialog`, `tabs`, `combobox`, `multiple`, `field`, `card`, `emptyState`, `dataTable` (kit) | standard pieces used above | | | | |

### Part D — AI, voice and the guided step flow

| Element | Purpose | Key props | Variants / states | a11y | Reuse |
|---|---|---|---|---|---|
| **NEW: voiceDictation** | one control to capture speech into text | `language`, `provider status`, `mode`, `disabled`, `onTranscript(lines)`, `onError` | idle, requesting-mic, connecting, listening (live level meter), stopping, reconnecting (attempt n/max), failed, denied (other session), permission-denied; mic vs remote-call audio source | button with pressed/live state, `aria-live` status text, keyboard start/stop shortcut, no colour-only cues | visit interviews, plan instructions, letters, any free-text field ("dictate into field" variant) |
| **NEW: liveTranscript** | show/edit the running transcript | `lines[] {words, confidence, corrected}`, `editable`, `showCorrected`, `onEdit`, `onAppend` | empty, streaming, editing, read-only; confidence colouring with legend; speaker chips | virtualized list with roving focus; edit with Enter/Esc; undo/redo per line | consults, telehealth, call notes, meeting minutes |
| **NEW: aiJobProgress** | honest modal/inline progress for long AI jobs | `title`, `phases[]` (queued → model running → saving), `estimate`, `cancellable` until commit, `infoCards[]` | running, done, error (retry), cancelled; inline banner variant that does not block reading | `role=progressbar` with real values, focus on Cancel, announce completion | any long server job (exports, imports, reports) |
| **NEW: aiSuggestionList** | AI-proposed items the user acts on (questions, exam items) | `items[] {text, tags, priority, reasoning, state}`, `onAsk/onDismiss/onRestore`, `persist` | new, done (asked), dismissed (by user / by AI), loading, empty; segment filter | list semantics, buttons with labels, reasoning disclosure | checklists, care gaps, coding suggestions |
| **NEW: decisionLog** | audited user overrides of AI output, each revertible | `decisions[]`, `scope` (list), `onRevert(id)`, `lockReason` | global popover vs per-list chip; in-force / superseded / reverted rows | menu/popover with headings, revert buttons with descriptive labels | any AI-curated list (problem lists, tasks, coding) |
| **NEW: undoToast** | short-lived confirmation with Undo | `message`, `onUndo`, `timeout`, `max` | stacked (≤4) | `role=status`, `aria-live=polite`, Undo reachable by keyboard | all destructive-but-reversible actions |
| **NEW: aiDraftReview** | review AI-written content before it lands | `items` (rows, fields, groups) with keep/clear, `onKeepAll/onClearAll/onUndo/onApply/onDiscard`, `owner` | owner review, blocked (someone else), saving, applying; tri-state group toggle | sticky region landmark, checkboxes with explicit "will be kept/cleared" text | AI-generated letters, plans, summaries, imports |
| **NEW: llmPicker** | choose the model tier | `options[] {value,label, speed, cost}`, `value`, `disabled`, `allowFusion` | inline select, settings row | labelled select with descriptions | any AI feature setting |
| **NEW: choiceDialog** | confirm with 2–3 distinct actions and explanatory cards | `title`, `items[] {icon, heading, description}`, `actions[]` (primary, secondary, third), `tone` | info, warning (overwrite) | dialog role, initial focus on safest action | overwrite/keep/regenerate decisions everywhere |
| **NEW: resizableSplitPane** | user-resizable panels (2×2 grids) | `orientation`, `min/max %`, `persistKey` | horizontal, vertical, grid | `role=separator` with `aria-orientation`, keyboard arrows to resize | dashboards, editors with preview |
| **NEW: elapsedTimer** | stopwatch that starts on activity and persists | `startOnActivity`, `value`, `onPersist` (debounced) | idle, running (pulse), paused | `aria-label` with spoken time | visits, calls, procedures |
| **NEW: encounterReadinessGauge** | completion/quality gauge with gaps | `metrics[]` (ring values), `elements[] {title, gaps[]}` | collapsed card, expanded tabs | value text, not colour only | documentation quality, onboarding checklists |
| **NEW: modelComparisonGrid** | side-by-side outputs of several models + consensus | `columns[] {model, items}`, `consensus`, `view` | consolidated / expanded | table semantics | any multi-source comparison |
| **NEW: citationMarkers + sourcesList** | numbered evidence references | `numbers[]`, `sources[] {n, url, title}`, `onPreview` | markers inline; sources collapsible; export toggle | links with names, not only numbers | reports, AI answers, articles |
| **NEW: inlineSpellcheck** | server/AI spelling marks in inputs and previews | `annotations[]`, `onApply`, `onIgnore` | flagged, ignored, loading suggestions | highlights with `aria-describedby`, popover keyboard navigable | all long text fields |
| **NEW: documentPreview** | live read-only rendering of a structured document with click-to-edit | `sections[]`, `onFieldClick`, `mode` (preview, narration, PDF) | live, PDF, narration | headings outline, skip links | notes, letters, summaries |
| **NEW: pdfViewer** | show/download an authenticated PDF | `src` (auth fetch), `onRegenerate`, `fullscreen` | loading, error ("could not be retrieved"), empty (generate) | iframe title, download link text | every generated document |
| **NEW: triageChipBar** | items awaiting a decision with per-item action menu | `items[]`, `actions[]`, `lockReason` | empty ("Nothing left to decide.") | menu buttons | any "to be decided" inbox |
| **NEW: telehealthWindow** | embedded video visit window | `src`, `layout` (join, expanded, pip, pill), `participants`, `timer`, `onClose` (confirm) | in meeting, waiting, minimized | focus management between call and page, keyboard move/resize | video visits, interpreter calls |
| kit `dialog` | all confirmations/progress | — | modal, side sheet (settings) | focus trap | — |
| kit `steps` | header progress nav of the wizard | — | done/active/locked steps | — | — |
| kit `tabs` | Assessment/Provider Instructions, Combined/Individual, Auto-conclude/score | — | — | — | — |
| kit `choice` | segmented toggles (visit mode, Consolidated/Expanded, transcriber version) | — | — | — | — |
| kit `toggle`/`field` | settings switches, mode select | — | — | — | — |
| kit `meter` | verification ring, confidence rings, progress | — | ring, bar | — | — |
| kit `status` | status dots (idle/loading/success/error) | — | dot | text alternative | — |
| kit `emptyState` | "No problems on record for this visit.", "No transcriptions yet" | — | — | — | — |

## API summary (AI, voice, steps)

### Part D — AI, voice and the guided step flow

| Method | Path | Payload / response | Used by |
|---|---|---|---|
| GET | `/soap-note/:id` | full note | load, reload, meeting availability |
| PATCH | `/soap-note/:id` | partial note (e.g. `{consultInterviewDurationMs}`) | interview timer, field autosave |
| PATCH | `/soap-note/:id/visit-workflow-state` | `{workflowState, allowDraftCancelRewind?}` | step transitions |
| PATCH | `/soap-note/:id/pre-consult` | `{dialog, llmModel}` → note | RN step 1 |
| PATCH | `/soap-note/:id/consult-ai` | `{dialog, llmModel}` → note | (no UI caller found) |
| POST | `/soap-note/:id/save-dialog` | `{consultDialog?, preConsultDialog?, providersInstructions?}` → note | NP step 1, plan instructions, order-only |
| POST | `/soap-note/:id/get-questions` | questions request → SuggestedQuestion[] | NP step 1, pre-consult finalize |
| GET / PATCH | `/soap-note/:id/suggested-questions[/:sqId]` | list / `{state}` | NP step 1 |
| POST | `/soap-note/:id/update-soa-questions[/stream]` | S/O/A generation request → `{soapNote, suggestedQuestions, diagnosisSearchResults, billableUpgrades}` | assessment, S/O+plan, provider instructions, z-codes |
| POST | `/soap-note/:id/multi-differential-diagnosis[/stream]` | `{dialog, llmModel, isReasoning, includeFindingsForDiagnosis, targetStateConsultMultiLlmAssessment?}` → `{soapNote, llmResponses}` | multi-LLM assessment |
| POST | `/gen-ai/compare-contrast/get-differentialdiagnosis` | `{dialog}` | legacy differential |
| POST | `/soap-note/:id/generate-plan[/stream]` | `{llmModel, providersInstructions, providerInstructionMode}` → note | plan generation |
| POST | `/soap-note/:id/generate-plan-order-only` | `{dialog, llmModel, isOrderOnlyInterview:true}` → note | order-only interview |
| POST | `/soap-note/:id/prepare-diagnoses-to-orders` | `{llmModel, relinkAll, previewOnly?}` → `{plan}` | relink orders |
| POST | `/soap-note/:id/hpi-mode-transform` | `{direction, llmModel}` | HPI layout switch |
| GET | `/soap-note/:id/draft`, `/draft/history` | Draft | draft review |
| PATCH | `/soap-note/:id/draft/selection`, `/draft/selection/all` | `{uncheckedKeys}` / `{cleared}` | draft review |
| POST | `/soap-note/:id/draft/apply`, `/draft/discard` | `{rewindToConsultInterview?}` → note | draft review |
| GET / POST | `/soap-note/:id/placement-decisions` | decision → `{log, effective, addedDiagnosis?}` | decision log |
| POST | `/soap-note/:id/placement-decisions/:decisionId/revert` | `{}` | undo |
| POST | `/soap-note/:id/export-master-suggestions[/stream]` | `{llmModel, subjectiveItems, assessmentItems, planItems}` → `{excludedItemKeys, anyLlmCallFailed}` | export after finalize |
| GET | `/master-export-bulk/patient/:patientId` | bulk master lists + clinical flags | master-list import |
| GET | `/soap-note/import-vitals-data?patientId&currentSoapNoteId` | `{height, noteDateInt}` | master-list import |
| POST | `/soap-note/:id/generate-multi-llm-complexity[/stream]`, `/soap-note/:id/generate-complexity` | `{}` / `{llmModel, recompute}` | complexity dialog |
| POST | `/soap-note-citations/generate-detail-preview-all[/stream]` | `{soapNoteId}` | citations |
| POST | `/soap-note-citations/check-detail-citation-by-soapnote` | `{soapNoteId}` → `{data}` | citations |
| POST | `/soap-note-citations/generate-detail-preview` | `{data, type}` → `{data:{relevantSentences}}` | detail preview |
| GET | `/reference-detail?type&id` | reference details | detail preview |
| POST / GET | `/soap-note/:id/spellcheck`, `/soap-note/spelling/suggestions?word` | note → annotations / suggestions | spelling |
| GET | `/soap-note/:id/patient-meeting-link` | `{inPerson, patientJoinUrl, meetingStatus}` | copy meeting link (header) |
| GET | `/reports/get-<app>-manual-soap-report/:id[?includeSources=true]`, `/reports/get-<app>-soap-narration-report/:id`, `/reports/get-<app>-soap-report/:id`, `/reports/get-file` | `{pdfUrl}` / blob | NP step 4 |
| GET | `/<avatar-vendor>/avatars`, `/<avatar-vendor>/voices` | lists | avatar page |
| WS | transcription backend (socket.io; v1 and v2 servers) + log upload endpoints | audio chunks, transcripts | transcribers |

## Open questions

### Shell / live exploration
- **Not observed live:**
  - the MA pre-consult interview (`rn-step1`) and its recorder, because no note was in `PRECONSULT_INTERVIEW` in the
    clinic;
  - the multi-model assessment step;
  - `CONSULT_EDIT_SOA`;
  - a `CLOSED` or `CANCELLED` note opened in the editor;
  - an order-only note in the editor.

  These are covered from code (Part D).
- **Receptionist:** the editor was not opened as the receptionist; read-only is expected from the permissions.
- **Not clicked:**
  - Finalize, Sign, Re-Sign, Regenerate and every AI generation (Generate Citations, Update Visit Note Summary,
    Recompute CPT), by the safety rules; the outcomes are documented from code.
  - "Visit Summary" and "Order PDFs", because they may generate PDFs server-side.
- **Import dialog:** why "Import from Master Lists" auto-opens on signed and plan-finalized notes is unclear from the
  UI. It may be a one-time prompt per note (Part A has the trigger rules).
- **State changed between reads:** one note listed as `CONSULT_EDIT_SOAP` with a plan draft came back as
  `CONSULT_PLAN_FINALIZED` (signed) on a later read. Other users were active on the shared dev site. This agent's
  writes were all aborted by the guard.
- **Site behaviour during the run:** the site was slow (navigation timeouts above 20 s) and its socket connection kept
  failing ("Connection issue" on the messaging bubble). Polling and real-time updates of the note, for example when
  another user edits it, could not be observed.

### Answered by the live pass (for the part questions below)
- **Read-only by role and state (Part A Q1, Part C):**
  - The MA opening an HP's consult note gets `readonlyMode=true`: a "Read-only" pill, summary rendering, add and
    favourite buttons greyed out, and no Link, Bulk delete or + Diagnosis. The MA therefore **cannot add orders** in
    consult states.
  - The MA edits the pre-consult (`rn-step2`).
  - The SA opening someone else's note is read-only too.
- **Live layout (Parts B and C):**
  - The A&P tab opens on the **A&P** sub-tab (Plan | A&P).
  - The toolbar order is: collapse ⇕, Plan | A&P, Link ▾ (Link unlinked orders / Link all orders), Bulk delete,
    + Diagnosis ▾ (Add from search / Add from favorites / Add from master list).
  - Below it: the medication-safety strip ("Medications look safe" + **Med Safety** refresh), then the chips.
  - Then the **To Be Decided** block, with **Move To ▾** (Differential Diagnosis / Problem List) and delete per row.
  - Then the diagnosis groups, and **Unlinked Orders** with **Add order ▾** (Add Lab Order, Add Imaging Order, Add
    Procedure Order, Add Referral Order, Add Medication, Add Vaccination). Its ⋮ has Link Diagnoses (All), Verify
    Medications & Codes, Export, Sync <e-Rx vendor>, and "LINK ICD-10S WITH PLAN": Relink All / Link only unlinked
    orders.
  - **Add Diagnosis** is a two-step dialog, "Step 1 of 2 — Choose type": DD Differential Diagnosis ("Working diagnosis
    with likelihood & risk scores"), PL Problem List ("Confirmed ongoing problem or condition"), ZCODES Z-Code
    ("Encounter reason, prevention, or social context"). Step 2 is a search with the hint "Type at least 2 characters
    to search." and a results table **ICD-10 Code | Name | Billable** (Yes/No), about 50 rows per query.
  - "Import from Master List — Choose list" offers DD / PL.
  - The medication favourites overlay shows "Favorites ×", "Add current item to favorites", "Add group", an owner
    filter "5 of 8 providers ▾", and items with details and owner.
- **PHR import/export buttons (Part C, `showMasterLogic`):** the ⬇ import and ⬆ export icons were visible on the
  history sections for both the HP and the MA.
- **Interview step and settings (Part D):**
  - The interview step is confirmed as a 2×2 dashboard:
    - **Questions** (Sick Visit Questions / Preventive Questions; tag chips such as "Symptom Assessment", "Diagnosis
      Clarification & Tuning", "Red Flag Identification"; info and delete per card);
    - **Differential (n)** (Sick Visit / Preventive; LIKELIHOOD and RISK columns; ICD verification ticks; "Presented
      Illness" group with "n candidates");
    - **Physical exam** (Sick Visit Exams / Preventive Exams; system tag + instruction);
    - **Problem list (n)** (+).
  - The bottom bar has the readiness gauge (score, two percentages, the phase "Gathering"), the transcriber dock
    ("BACKEND · AWS · REC" status dots, mic, camera-off, Transcript, language "English ▾", engine "v2.0 ▾", refresh)
    and the timer "00:00".
  - The settings drawer content matches Part D.

### Part A — Subjective & Objective

1. **No live check (by design for this part).** Labels, visibility per state and per role are from code; the shell part's
   browser pass should confirm which roles get `readOnlyMode=false` in which state (the forms never check
   permissions themselves).
2. **Screening ↔ problem link save endpoint** is inside a lazy chunk (`app-problem-link-dialog`) and was not traced;
   the read endpoint path `/screening/:id/linked-problems` is inferred from the method name.
3. **`reasonForVisit`** is part of the subjective payload but has no input in the form — where is it set (appointment
   reason)? Not visible in this code path.
4. **AI exclusion reasons** for the Export Master Data dialog arrive from `export-master-suggestions` (SSE); the exact
   reason wording is server-generated.
5. **Repeated-vitals legacy text** (`repeatedVitals`) and the deprecated General Appearance / Physical Exam fields
   still render when old notes have data; whether new notes can ever fill them is unclear.
6. The guard aborts non-GET calls, so in the live app the allergy autocomplete (`POST /<eRxVendor>/searchAllergy`),
   spell-check scan (`POST /soap-note/:id/spellcheck`) and all autosaves will fail visibly or silently — expected.
7. **Suspicious / worth flagging (no instructions were found in code text):**
   - Hard-coded demo conversation transcripts ship in the forms bundle (an RN pre-consult script, a provider consult
     script and a plan-dictation script; one addresses a sample first name) — test fixtures left in production code.
   - The forms `console.log` clinical data: "Form Values" of the subjective payload, the full medications array as
     JSON on every change, ROS/HPI edit items, allergy dialog input data — clinical data leaks into the browser
     console.
   - Vendor (e-prescribing) name appears in user-facing tooltips and toasts.

### Part B — Assessment & clinical decision support

- Runtime look not verified (code-only part): exact visual order of toolbar items, whether the lists layout is ever
  shown to users in current states (it appears in `SOAPNOTE_CONSULT_EDIT_SOA` and the assessment-for-plan dialog).
- `RULING_OUT` action and legacy `CURRENT` "Diagnoses" list exist in models/validation but have no input in the current
  UI — confirm with backend whether old notes still carry them.
- Assessment text fields (overall health summary, patient consult summary, well-visit summary, comments) have a save
  path (`PATCH /assessment/:id`) but no visible editor in the current assessment templates — they appear only in AI
  panels/previews (Part D / shell part).
- The feature-flag object that hides add/edit/keep group, several placement moves, master-list import in the interview
  and the "owned" badge is a front-end constant (all `true`); whether it is meant to be toggled per tenant is unknown.
- Well-visit CPT selector saves on open even in read-only mode (no guard in code) — needs live confirmation; would be a
  write on view.
- `POST /soap-note/evidence-flowchart` has no UI caller; Investigate node clicks do nothing.
- Two different E/M fee tables (CPT tab vs CPT Codes panel) and inconsistent time bands — which is authoritative for
  billing is unclear (server may recompute).
- Consensus mode of the clinical selection dialog (levels 1–4) depends on the backend returning multi-model results;
  not observable without running a verification (not allowed).
- `app-icd-chips` is declared but unused by the editor; `app-code-candidate-dialog` is a terminology (LOINC/UCUM) dialog,
  not a diagnosis one.

### Part C — Plan — orders, favourites, medications

- The browser was not used for this part: live layout, actual header-button overflow, and the default sub-tab on opening need the shell part's observations.
- `showMasterLogic` returns a function reference (always truthy) — confirm in the UI whether the PHR Import/Export buttons are always visible.
- Whether **Verify Lab Orders & Codes**, **Send All Referral Orders via Email** and **Sync <e-Rx vendor> Medications** are reachable anywhere (they exist as action keys but are not in the configured header buttons).
- Server-side enforcement of e-Rx sync before signing (NOT_SYNCED meds) is inferred, not seen in the client.
- Whether nurses (MA) can add orders depends on the editor's read-only rule for their states (no plan-specific permission check in the plan code); the shell part must confirm.
- External e-Rx iframe content and its prescription workflow could not be observed (third-party host blocked; code has no postMessage contract).
- Care-plan goal status from the note (`/care-plan-goals/:id/soap-status`) is not referenced by the editor chunks — confirm it is only in the PHR module.

### Part D — AI, voice and the guided step flow

- No AI generation, recording or telehealth call could be run (look-only); actual AI outputs, SSE payloads, speaker
  diarization (the UI shows no speaker labels — the backend may prefix lines), and real latencies are inferred from code.
- When exactly the server sets `activeDraftSection` (which generations produce an AI draft vs write directly) is not
  visible client-side; `draft/history` and `POST draft/discard` have no UI caller.
- `runPlanThenBackgroundSo` (plan first, S/O in the background) and `copyPlanPromptAndOpenGPT` (copies the whole note
  into the clipboard with a prompt and opens an external chat-AI or evidence website) are implemented but have no UI
  caller found — possibly feature-flagged or dead; the second would send PHI to a third party.
- `PATCH /soap-note/:id/consult-ai` and the compare/contrast differential endpoint are wired but appear unused by the
  current consult step.
- Feature flags (`moveTbdToDd`, `importFromMpl`, `addGroup`, `movePlToDd`, `disableDiagnosisVerification`, verification
  enabled) are environment-driven; their production values are unknown.
- The front-end environment ships an avatar-vendor API key, telehealth/transcription server URLs and **test login
  credentials for four roles** (values not copied) — security concern to flag; also canned demo conversations used by
  transcriber testing helpers.
- The "visit score" (complexity %) is branded and its formula is server-side; meaning for clinicians unclear.
