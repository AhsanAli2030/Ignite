# SOLACE Clinic — roles and access

> Part of the SOLACE Clinic spec ([README](README.md)). Sources: the reference app's role and permission catalogue (read-only GETs as super admin), its front-end permission checks *(from code)*, and a page-by-page walk as four test roles (*observed*). The screens that manage roles live in [modules/11-settings-access.md](modules/11-settings-access.md).

## 1. The access model SOLACE keeps, and what it fixes

SOLACE keeps the reference app's **role + permission** model:
- 19 roles, 218 permissions in 13 groups;
- per-user extra permissions on top of the role;
- a per-role status-transition map for services;
- clinic scoping.

It fixes the defects found while exploring:

| # | Rule in SOLACE | Why (what the reference app does) |
|---|---|---|
| A1 | **The server is the boundary.** Every route and button is also enforced by the API. The UI only hides what the API would refuse | Several pages open for roles the API then refuses: RC opens Permissions and gets "Super admin only"; inventory, stats, messages, notification deliveries and video calls have no route permission at all |
| A2 | **Permissions are described and grouped by screen.** Each has a plain-language label, a "needs" (prerequisite) list and an "included in" list. Restrictive permissions (read-only auditor) are flagged | The role editor offers 218 raw codes with no descriptions. Only the read-only matrix screen shows 89 of them with labels |
| A3 | **Roles are edited in the matrix itself**, with diff, search and "compare two roles". System roles are protected; roles show member and grant counts | The role drawer opens with an **empty** permission box on edit, so saving would wipe the role. Junk roles exist ("12", "Test123"). Super admin and patient roles are editable like any other |
| A4 | **Effective permissions refresh live**, not "at next sign-in"; a role change is audited (who, when, before/after) | Permissions are a snapshot in the sign-in token; role and transition changes record no actor |
| A5 | **Status changes come from one transition table per workflow**, editable as a diagram. Each transition carries the roles allowed, guards and side effects; the menu shows exactly the allowed ones | Transitions are per-user maps delivered at login; "Mark as closed" is allowed but never shown; unknown states fall back silently |
| A6 | **Clinic scoping is explicit.** Every record belongs to a clinic; "all clinics" is a permission, not a role side-effect. The clinic switcher shows the clinic's timezone | A clinic header on every call; clinic-wide lists reload on switch; "all clinics" is a permission no role holds |
| A7 | **Every write button checks the same permission the API checks.** No "open the form, fail on save" | Most settings tables show Add/Edit to everyone and fail on save; PHR "Add external result" ignores its permission |
| A8 | **A read-only auditor mode** blocks every save, send and delete for that user, including super admins who hold it | The same, kept |

## 2. Roles

SOLACE ships these roles as **templates** (renamable, with display names). The table is the reference app's full role list:


Description text is the stored description (functional, not personal data). "Grants" = number of permissions in
`/role/permission-matrix` (of 218).

| # | Role (`name`) | UI label (Permission Matrix) | Abbr | Type | Description | Grants | Landing route |
|---|---|---|---|---|---|---|---|
| 1 | `SUPER_ADMIN` | (hidden from matrix) | SA | NON_MEDICAL | Super Administrator with full access | 70 (+ implicit all) | first allowed menu entry (Dashboard) |
| 2 | `RECEPTIONIST` | Receptionist | Rec | NON_MEDICAL | Staff member who manages appointments | 106 | `/dashboard/visits` |
| 3 | `NURSE_RN` | Nurse Rn | RN | MEDICAL | Registered Nurse with nursing care responsibilities | 101 | `/dashboard/service-instances` |
| 4 | `HEALTHCARE_PROVIDER` | Healthcare Provider | HCP | MEDICAL | Healthcare provider with general medical access | 85 | `/dashboard/service-instances` |
| 5 | `SUPERVISING_PROVIDER` | Supervising Provider | Sup | MEDICAL | Supervising Provider with enhanced medical access and dashboard oversight | 109 | first allowed menu entry |
| 6 | `NOTE_CLOSER` | Note Closer | Note | MEDICAL | Note Closer role — signs and approves SOAP notes. | 23 | `/dashboard/visit-note-manual/approval` |
| 7 | `LAB_TECHNICIAN` | Lab Technician | Lab | MEDICAL | Laboratory technician handling lab work | 65 | first allowed |
| 8 | `CLINIC_ADMIN` | Clinic Admin | CA | NON_MEDICAL | Clinic Administrator with management access | 103 | first allowed |
| 9 | `HUB_ADMIN` | Hub Admin | HA | NON_MEDICAL | Administrator managing hub operations | 92 | first allowed |
| 10 | `BILLING_ADMIN` | Billing Admin | Bill | NON_MEDICAL | Billing administrator with access to billing and pricing management | 28 | first allowed |
| 11 | `AUDITOR` | Auditor | Aud | NON_MEDICAL | View-only auditor access — cannot mutate any data. | 78 | first allowed |
| 12 | `TESTER` | Tester | Test | NON_MEDICAL | Tester role for QA purposes | 106 | first allowed |
| 13 | `INVENTORY_ADMIN` | Inventory Admin | InvA | NON_MEDICAL | Full access: manage both inventory and sales | 42 | first allowed |
| 14 | `INVENTORY_MANAGER` | Inventory Manager | InvM | NON_MEDICAL | Manage inventory: items, transfers, orders (NO sales access) | 39 | first allowed |
| 15 | `RPM_AI_USER` | Rpm Ai User | RAU | MEDICAL | RPM AI user - view dashboard, patients, scores. Combine with NURSE/HEALTHCARE_PROVIDER for role-specific views. | 6 | `/dashboard/rpm-ai` *(inferred)* |
| 16 | `PATIENT` | Patient | Pat | NON_MEDICAL | Patient with access to their own records | 4 | patient portal (blocked from staff UI) |
| 17 | `Test123` | Test123 | T | NON_MEDICAL | — | 1 (`CARE_PLAN_MANAGE`) | — |
| 18 | `Test1243` | Test1243 | T | NON_MEDICAL | — | 1 (`CARE_PLAN_MANAGE`) | — |
| 19 | `12` | 12 | 1 | NON_MEDICAL | "12" | 0 | — |

UI label = `_a(name)`: lower-case, split on `_`, capitalise each word (so `NURSE_RN` → "Nurse Rn", `RPM_AI_USER` →
"Rpm Ai User" — awkward; the new product should store a display name). Abbreviation = fixed map for the 15 known
roles, otherwise the first letters of each `_` part (max 4). The four test accounts used for this spec hold
exactly one role each: SA = `SUPER_ADMIN`, RC = `RECEPTIONIST`, MA = `NURSE_RN`, HP = `HEALTHCARE_PROVIDER`.

**SOLACE role templates** (display names): Super admin · Clinic admin · Hub admin · Billing admin · Front desk (receptionist) · Medical assistant / nurse · Provider · Supervising provider · Note closer (approver) · Lab technician · Inventory admin · Inventory manager · Remote-monitoring user · Auditor (read-only) · Tester (QA, non-production only) · Patient (portal only). Test/junk roles are not carried over.

## 3. How permissions gate the app


**Where permissions come from.** Login returns the user (`userId, roles[], permissions[], serviceInstanceTransitions{}`)
inside `localStorage.user`; the front end caches the permission set (`getPermissionSet()`) and re-reads it only when
the stored string changes. Permissions are therefore a **snapshot taken at sign-in**: every role/permission edit
says "changes apply at next sign-in".

| Check | Rule | Used for |
|---|---|---|
| `hasPermission(p)` | `true` if the user has role `SUPER_ADMIN`, or `p` is empty, or (array) **any** of `p` is held, or `p` is held | route guard, menus, tabs, most buttons |
| `hasStrictPermission(p)` | same, **without** the Super Admin bypass | rules that must also bind Super Admin, e.g. `isReadOnly = hasStrictPermission(AUDIT_READ_ONLY_ACCESS)` and the landing-route search for entries marked `strict` |
| `isSuperAdmin` | `roles` contains `SUPER_ADMIN` | Super-Admin-only Settings tabs; Permission Matrix hides the SA column ("holds every permission implicitly") |
| `hasStaffAccess` | not a `PATIENT`, or Super Admin | the route guard sends patients to `/auth/login?patientPortal=1` |
| `canAccessAllClinics` | `hasPermission(CLINIC_ACCESS_ALL_CLINICS)` | clinic switcher lists every clinic (`GET /clinic?per_page=1000`) instead of the user's clinics |
| `hasSuperAdminSoapBypass` | env flag `allowSuperAdminSoapAccessBypass` && SA (flag is **false** in this build) | visit-note access bypass |
| `serviceInstanceTransitions` | per-user map `fromState → [toStates]` delivered with the login | which status changes a user may apply to a service instance (see §State transitions) |

**Route guard** (`canActivate`): non-staff → patient login; if the route has `data.permission` (one key or an
any-of array) and `hasPermission` fails, the user is redirected to their **landing route** (or the navigation is
cancelled if they are already there). Landing route = first match of
`RECEPTIONIST → /dashboard/visits`, `NURSE_RN → /dashboard/service-instances`,
`HEALTHCARE_PROVIDER → /dashboard/service-instances`, `NOTE_CLOSER → /dashboard/visit-note-manual/approval`,
otherwise the first menu entry whose `allowedPermissions` pass.

Route permissions in this group: `roles`, `permissions`, `settings` → `VIEW_SETTINGS`; `service` →
`VIEW_SERVICE_CATALOG`; `cpt-insurance-pricing` → `CPT_PRICING_ACTION_OPEN_PAGE`; `departments` →
`VIEW_DEPARTMENTS`; `cities` → `VIEW_CITIES`; `states` → `VIEW_STATES`; `stats` and
`notification-deliveries-v2` → **no permission** (any signed-in staff member).

**Settings tab gating.** The tab list is built in this order, then filtered:
1. 15 base tabs: System Lab Tests, Common Lab Tests, Diagnosis Keywords, Lab Tests Catalog, System Imaging Tests,
   System Procedures, System Vaccinations, Results, Result Option Sets, Cpt Code, Appointment & service state
   transitions, Visit Note State Transitions, External Providers, System Health, Fax Testing;
2. **Developer Tools** if the build mode is `local` or `development` (true on the reference dev site);
3. **Cities** if `VIEW_CITIES`; **EHI Export** if `EXPORT_PATIENT_EHI` or `EXPORT_TENANT_EHI`; **Audit Logs** if
   `AUDITTRACES_READ_RECORD`;
4. if Super Admin: Permission Matrix, User Permissions, Notification Deliveries, Clinic Holidays, User Preference
   Defaults, AI Models, AI Model Analysis, Custom Added Lab Tests;
5. filter: each base tab is kept only if `hasPermission(SETTINGS_TAB_x)`; "Results" **and** "Result Option Sets"
   share `SETTINGS_TAB_RESULTS`; tabs with no key (Developer Tools and the conditional ones) are always kept.

| Tab | Permission key |
|---|---|
| System Lab Tests | `SETTINGS_TAB_SYSTEM_LAB_TESTS` |
| Common Lab Tests | `SETTINGS_TAB_COMMON_LAB_TESTS` |
| Diagnosis Keywords | `SETTINGS_TAB_DIAGNOSIS_KEYWORDS` |
| Lab Tests Catalog | `SETTINGS_TAB_GLOBAL_LAB_TESTS` |
| System Imaging Tests | `SETTINGS_TAB_SYSTEM_IMAGING_TESTS` |
| System Procedures | `SETTINGS_TAB_SYSTEM_PROCEDURES` |
| System Vaccinations | `SETTINGS_TAB_SYSTEM_VACCINATIONS` |
| Results, Result Option Sets | `SETTINGS_TAB_RESULTS` |
| Cpt Code | `SETTINGS_TAB_CPT_CODES` |
| Appointment & service state transitions | `SETTINGS_TAB_APPOINTMENT_STATE_TRANSITIONS` |
| Visit Note State Transitions | `SETTINGS_TAB_VISIT_NOTE_STATE_TRANSITIONS` |
| External Providers | `SETTINGS_TAB_EXTERNAL_PROVIDERS` |
| System Health | `SETTINGS_TAB_SYSTEM_HEALTH` |
| Fax Testing | `SETTINGS_TAB_FAX_TESTING` |
| Cities | `VIEW_CITIES` |
| EHI Export | `EXPORT_PATIENT_EHI` ∨ `EXPORT_TENANT_EHI` (the "Export all patients" button needs `EXPORT_TENANT_EHI`) |
| Audit Logs | `AUDITTRACES_READ_RECORD` |
| Permission Matrix … Custom Added Lab Tests (8 tabs) | role `SUPER_ADMIN` (no permission key) |
| Developer Tools | build mode only |

`?tab=` deep link: only the aliases `custom-lab-tests`, `custom-lab-orders`, `custom-added-lab-tests`
(→ "Custom Added Lab Tests") and `custom-medications`, `custom-added-medications` (→ "Custom Added Medications",
a tab that no longer exists, so it silently falls back to the first tab) are honoured; the paths
`/dashboard/settings/<alias>` and `/dashboard/<alias>` redirect to `/dashboard/settings?tab=<alias>`. No other
tab is deep-linkable and the active tab is not written to the URL (refresh → first tab).

**Write permissions vs. UI.** The tables in this group do **not** hide Add/Edit for users without the
`…_CREATE_RECORD` / `…_UPDATE_RECORD` keys — the drawer opens and the API rejects the save (`showHttpError`).
Exceptions that check in the UI: CPT pricing (`EDIT_CPT_INSURANCE_PRICING` → read-only grid), EHI export
(`EXPORT_TENANT_EHI` → "Export all patients" button), Permission Matrix/User Permissions (SA only).

**Read-only (auditor) mode.** `AUDIT_READ_ONLY_ACCESS` (the `AUDITOR` role) is a *restrictive* permission — "View
only: block every save, send and delete; hide Administration". It is checked with `hasStrictPermission`, so it
would also restrict a Super Admin who held it.

## 4. What each test role sees

### 4.1 Top navigation per role *(observed)*

| Role | Lands on | Top navigation, left to right |
|---|---|---|
| Super admin (`SUPER_ADMIN`) | Dashboard | Dashboard · Patient reports · Appointments · Availability · Patients · Encounters · Services · Visit notes ▾ · More ▾ · fax · science · photo_camera · folder · notifications |
| Receptionist (`RECEPTIONIST`) | Encounters | Dashboard · Appointments · Availability · Patients · Encounters · Services · More ▾ · fax · notifications |
| Medical assistant / nurse (`NURSE_RN`) | Services | Dashboard · Patient reports · Appointments · Patients · Encounters · Services · More ▾ · fax · notifications |
| Healthcare provider (`HEALTHCARE_PROVIDER`) | Services | Patient reports · Appointments · Availability · Patients · Encounters · Services · Visit notes ▾ · More ▾ · science · photo_camera · folder · notifications |

Icon buttons on the right, by role:
- **Super admin:** fax, lab, camera, documents and notifications.
- **Receptionist and medical assistant:** fax and notifications.
- **Provider:** lab, camera, documents and notifications.

The "More" mega-menu holds two groups (Clinical, Administration), filtered by permission; see [modules/01-auth-shell.md](modules/01-auth-shell.md).

### 4.2 Role × page matrix *(observed)*

✓ = the page opens. ✗ → X = the route guard sent the role to page X, its landing page. err = the page did not load during the walk (slow or failing backend); the module files cover these from code.

| Route | Super admin | Receptionist | Medical assistant | Provider | Page heading (super admin) |
|---|---|---|---|---|---|
| `/dashboard/stat-dashboard` | ✓ | ✓ | ✓ | ✗ → service-instances | h3: Loading Executive Dashboard · h1: Healthcare Dashboard |
| `/dashboard/patient-report-review` | ✓ | ✗ → patient | ✓ | ✓ | h1: Patient Report Review |
| `/dashboard/schedule` | ✓ | ✓ | ✓ | ✓ | h1: Appointments |
| `/dashboard/availability` | ✓ | ✓ | ✗ → service-instances | ✓ | h1: Availability |
| `/dashboard/patient/all` | ✓ | ✓ | ✓ | ✓ | h1: Patients |
| `/dashboard/patient` | ✓ | ✓ | ✓ | ✓ |  |
| `/dashboard/patient/create` | ✓ | ✓ | ✓ | ✓ |  |
| `/dashboard/patient/existing` | ✓ | ✓ | ✓ | ✓ |  |
| `/dashboard/patient/action` | ✓ | ✓ | ✓ | ✓ |  |
| `/dashboard/patient/merge` | ✓ | ✗ → visits | ✗ → service-instances | ✗ → service-instances | h1: Patient Merge · h2: Left Patient · h2: Right Patient |
| `/dashboard/visits` | ✓ | ✓ | ✓ | ✓ | h1: Patient Encounters |
| `/dashboard/service-instances` | ✓ | ✓ | ✓ | ✓ | h1: Services |
| `/dashboard/visit-note-manual/approval` | ✓ | ✗ → visits | ✗ → service-instances | ✗ → service-instances | h1: Visit Note Approval |
| `/dashboard/visit-note-manual/visit-note-addendums` | ✓ | ✗ → visits | ✗ → service-instances | ✓ | h1: Visit Note Addendums |
| `/dashboard/visit-note-manual/completed-visit-notes` | ✓ | ✗ → visits | ✗ → service-instances | ✓ | h1: Completed Visit Notes |
| `/dashboard/visit-note-manual/create-visit-note-manual` | ✓ | ✓ | ✓ | ✓ | h3: Chief Complaint · h3: History of Present Illness (HPI) · h3: Review of Systems (ROS) |
| `/dashboard/specimens` | ✓ | ✗ → visits | ✓ | ✓ | h1: Specimens |
| `/dashboard/order-notes` | ✓ | ✗ → visits | ✗ → service-instances | ✓ | h1: Order Notes |
| `/dashboard/official-letters` | ✓ | ✓ | ✗ → service-instances | ✓ | h1: Official Letters |
| `/dashboard/work-note` | ✗ → stat-dashboard | ✗ → visits | ✗ → service-instances | ✗ → service-instances | h3: Loading Executive Dashboard · h1: Healthcare Dashboard |
| `/dashboard/cpt-insurance-pricing` | ✓ | ✗ → visits | ✗ → service-instances | ✗ → service-instances | h1: CPT Pricing |
| `/dashboard/rpm-ai` | ✗ → patient | ✗ → patient | ✗ → patient | ✗ → patient |  |
| `/dashboard/inbound-fax` | ✓ | ✓ | ✓ | ✗ → service-instances | h1: Incoming Fax |
| `/dashboard/messages` | ✓ | ✓ | ✓ | ✓ | h2: Messages · h2: Select a conversation |
| `/dashboard/video-calls` | ✓ | ✓ | ✓ | ✓ | h2: Video Calls Test |
| `/dashboard/hubs` | ✓ | ✗ → visits | ✗ → service-instances | ✗ → service-instances | h1: Hubs · h2: Error |
| `/dashboard/clinics` | ✓ | ✗ → visits | ✗ → service-instances | ✗ → service-instances | h1: Clinics · h2: Error |
| `/dashboard/insurances` | ✓ | ✓ | ✓ | ✗ → service-instances | h1: Insurances · h2: Error |
| `/dashboard/staff` | ✓ | ✗ → visits | ✗ → service-instances | ✗ → service-instances | h1: Staff · h2: Error |
| `/dashboard/consultants` | ✓ | ✗ → visits | ✗ → service-instances | ✗ → service-instances | h2: Consultant Table · h2: Error |
| `/dashboard/departments` | ✓ | ✓ | ✓ | ✗ → service-instances | h1: Departments · h2: Error |
| `/dashboard/states` | ✓ | ✓ | ✓ | ✗ → service-instances | h1: States · h2: Error |
| `/dashboard/cities` | ✓ | ✓ | ✗ → service-instances | ✗ → service-instances | h1: Cities |
| `/dashboard/service` | ✓ | ✓ | ✓ | ✓ | h1: Service catalog |
| `/dashboard/payment-devices` | ✓ | ✓ | ✓ | ✗ → service-instances | h1: Payment devices |
| `/dashboard/reports` | ✓ | ✗ → visits | ✗ → service-instances | ✗ → service-instances | h1: Reports |
| `/dashboard/settings` | ✓ | ✓ | ✓ | ✓ | h2: Available System Lab Tests |
| `/dashboard/settings/roles` | ✓ | ✓ | ✓ | ✓ | h2: Available System Lab Tests |
| `/dashboard/settings/services` | ✓ | ✓ | ✓ | ✓ | h2: Available System Lab Tests |
| `/dashboard/settings/departments` | ✓ | ✓ | ✓ | ✓ | h2: Available System Lab Tests |
| `/dashboard/settings/permissions` | ✓ | ✓ | ✓ | ✓ | h2: Available System Lab Tests |
| `/dashboard/roles` | ✓ | ✓ | ✓ | ✓ | h2: Role Table |
| `/dashboard/permissions` | ✓ | ✓ | ✓ | ✓ | h2: Permission Table |
| `/dashboard/stats` | ✓ | ✓ | ✓ | ✓ | h1: Visit Note State Transitions · h2: State Transition History · h2: Visit Note State Transitions |
| `/dashboard/notification-deliveries-v2` | ✓ | ✓ | ✓ | ✓ | h2: Notification Deliveries V2 |
| `/dashboard/user-settings` | ✓ | ✓ | ✓ | ✓ | h2: User Preferences |
| `/dashboard/profile` | ✗ → stat-dashboard | ✗ → visits | ✗ → service-instances | ✗ → service-instances | h1: Healthcare Dashboard |
| `/dashboard/inventory` | ✓ | ✓ | ✓ | ✓ |  |
| `/dashboard/inventory/overview` | err | ✓ | ✓ | ✓ |  |
| `/dashboard/inventory/categories` | err | ✓ | ✓ | ✓ |  |
| `/dashboard/inventory/item-definitions` | ✓ | ✓ | ✓ | ✓ | h1: Inventory Management · h2: Item Definition Management · h3: No Item Definitions found |
| `/dashboard/inventory/trackable-items` | ✓ | err | ✓ | ✓ | h1: Inventory Management · h2: Trackable Item Management · h3: No Trackable Items found |
| `/dashboard/inventory/transfer-items` | ✓ | err | ✓ | ✓ | h1: Inventory Management · h2: Transfer Item Management · h3: No Transfer Items found |
| `/dashboard/inventory/user-stats` | ✓ | err | ✓ | ✓ | h1: Inventory Management · h2: User Inventory Distribution · h3: Unassigned Items (0) |
| `/dashboard/visit-note` | ✗ → service-instances | ✗ → service-instances | err | ✓ | h1: Services |
| `/dashboard/new-phr` | ✓ | ✓ | err | err | h1: Appointments |
| `/clinic-holidays` | ✗ → stat-dashboard | ✗ → visits | ✗ → service-instances | err | h3: Loading Executive Dashboard · h1: Healthcare Dashboard |
| `/odh-catalog/industries` | ✗ → stat-dashboard | ✗ → visits | ✗ → service-instances | ✗ → service-instances | h3: Loading Executive Dashboard · h1: Healthcare Dashboard |
| `/odh-catalog/occupations` | ✗ → stat-dashboard | ✗ → visits | ✗ → service-instances | ✗ → service-instances | h3: Loading Executive Dashboard · h1: Healthcare Dashboard |
| `/patients` | ✗ → stat-dashboard | ✗ → visits | ✗ → service-instances | ✗ → service-instances | h3: Loading Executive Dashboard · h1: Healthcare Dashboard |

### 4.3 Service status changes each role may make *(from the sign-in token)*

| Role | Allowed service-instance transitions (from → to) |
|---|---|
| Super admin (`SUPER_ADMIN`) | NEW → CONFIRMED, DECLINED, CANCEL, ERROR; CONFIRMED → NEW, IN_PROGRESS, CLOSED, CANCEL, ERROR; IN_PROGRESS → COMPLETE, CLOSED, CANCEL, ERROR; COMPLETE → CLOSED; DECLINED → NEW |
| Receptionist (`RECEPTIONIST`) | NEW → CONFIRMED, DECLINED, CANCEL, ERROR; CONFIRMED → NEW, IN_PROGRESS, CANCEL, ERROR; IN_PROGRESS → COMPLETE, CLOSED, CANCEL, ERROR; COMPLETE → CLOSED; DECLINED → NEW |
| Medical assistant / nurse (`NURSE_RN`) | NEW → CONFIRMED; CONFIRMED → IN_PROGRESS, CLOSED; IN_PROGRESS → COMPLETE, CANCEL |
| Healthcare provider (`HEALTHCARE_PROVIDER`) | NEW → CONFIRMED, DECLINED, CANCEL; CONFIRMED → IN_PROGRESS, CANCEL; IN_PROGRESS → COMPLETE, CANCEL |

The transition tables themselves (appointment, service instance, visit note) and how they are edited are in [modules/11-settings-access.md](modules/11-settings-access.md) and [SPEC.md](SPEC.md) §7.

## 5. Role × permission matrix — grouped by screen (89 permissions)


Columns are every role except Super Admin (SA implicitly holds all). Abbreviations: Rec = Receptionist, RN =
Nurse (MA), HCP = Healthcare Provider, Sup = Supervising Provider, Note = Note Closer, Lab = Lab Technician,
CA = Clinic Admin, HA = Hub Admin, Bill = Billing Admin, Aud = Auditor, Test = Tester, InvA/InvM = Inventory
Admin/Manager, RAU = RPM AI User, Pat = Patient, T1 = "Test123", T2 = "Test1243", X12 = role "12". The
"Needs" text uses the UI's short labels (text before the first "(", ":" or ";").

| Module › group | Permission (UI label) — `CODE` | Needs / included in | Rec | RN | HCP | Sup | Note | Lab | CA | HA | Bill | Aud | Test | InvA | InvM | RAU | Pat | T1 | T2 | X12 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Dashboard | Show the Dashboard (KPIs) — `VIEW_DASHBOARD` |  | ● | ● |  | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| Reports | Open Reports: list the reports of each type you hold — `VIEW_REPORTS` |  |  |  |  | ● | ● |  | ● | ● | ● | ● |  |  |  |  |  |  |  |  |
| Reports | CDS report: generate it and see it in the list — `REPORT_GENERATE_CDS` | needs Open Reports |  |  |  | ● |  |  | ● | ● | ● |  |  |  |  |  |  |  |  |  |
| Reports | Appointment Status report: generate it and see it in the list — `REPORT_GENERATE_APPOINTMENT_STATUS` | needs Open Reports |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| Reports | Payment Reconciliation report: generate it and see it in the list — `REPORT_GENERATE_PAYMENT_RECONCILIATION` | needs Open Reports |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| Reports | Patient Lead Source report: generate it and see it in the list — `REPORT_GENERATE_LEAD_SOURCE` | needs Open Reports |  |  |  | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| Patient Reports | Open Patient Reports: review every report of the clinic — `PATIENT_REPORT_REVIEW_ALL_ORDERS` |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| Patient Reports | Open Patient Reports: review reports on the user's own orders (plus external and unlinked ones) — `PATIENT_REPORT_REVIEW_OWN_ORDERS` | included in Open Patient Reports |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| Appointments | Show Appointments in the menu — `VIEW_APPOINTMENTS` |  | ● | ● | ● | ● |  |  | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |
| Appointments | Book appointments — `APPOINTMENT_CREATE` | needs Show Appointments in the menu | ● | ● | ● | ● |  |  |  | ● |  |  | ● |  |  |  |  |  |  |  |
| Appointments | Edit, reschedule, cancel or no-show appointments — `APPOINTMENT_UPDATE_APPOINTMENT` | needs Show Appointments in the menu | ● | ● | ● | ● |  |  |  | ● |  |  | ● |  |  |  |  |  |  |  |
| Appointments | Add and resolve appointment notes (reading them comes with Show Appointments) — `APPOINTMENT_NOTES_ACCESS` | needs Show Appointments in the menu | ● | ● | ● | ● | ● |  |  |  | ● | ● | ● |  |  |  |  |  |  |  |
| Availability | Show Availability in the menu and see providers' hours — `VIEW_AVAILABILITY` |  | ● |  | ● |  |  |  |  |  |  | ● | ● |  |  |  |  |  |  |  |
| Availability | Edit availability: add, change and delete hours, including the Add-hours tools on the Appointments calendar — `DOCTORSCHEDULE_CREATE_SCHEDULE` | needs Show Availability in the menu and see providers' hours | ● | ● | ● | ● |  |  | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| Availability | Every provider's availability: edit anyone's hours (without it: own only) — `APPOINTMENT_MANAGE_ALL_PROVIDERS` | needs Edit availability | ● | ● |  | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| Patients › Patient list | Show Patients in the menu — `VIEW_PATIENTS` |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |
| Patients › Patient list | Patient list spans every clinic, not only the selected one — `PATIENTS_READ_ALL_CLINICS` | needs Show Patients in the menu |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |
| Patients › Patient list | Register and edit patients (everywhere the patient form appears) — `PATIENTS_CREATE_PATIENT` |  | ● | ● | ● | ● |  |  |  |  |  |  | ● |  |  |  | ● |  |  |  |
| Patients › Patient list | See inactive patients and the status column; with Register and edit patients, also activate or deactivate them — `UPDATE_PATIENT_STATUS` | needs Show Patients in the menu | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| Patients › Patient list | Patient list menu: Billing Report — `PATIENTS_ACTION_BILLING_REPORT` | needs Show Patients in the menu | ● |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| Patients › Patient list | Patient list menu: Add External Results (a shortcut; the PHR offers it too) — `PATIENTS_ACTION_ADD_EXTERNAL_RESULTS` | needs Show Patients in the menu |  | ● | ● |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| Patients › Registration & activation | Resend the registration email — `PATIENTS_SEND_PATIENTREGISTRATION` | needs Show Patients in the menu | ● | ● | ● | ● |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |
| Patients › Registration & activation | Send or generate the activation link (email or text); shown only with Resend the registration email — `PATIENTS_ACTION_SEND_ACTIVATION_LINK` | needs Resend the registration email | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| Patients › Health record (PHR) | Open a patient's health record (PHR): record, vitals, visit notes, orders — `PHR_ACCESS` |  | ● | ● | ● | ● | ● |  |  |  | ● | ● |  |  |  |  |  |  |  |  |
| Patients › Health record (PHR) | Edit PHR master lists (allergies, medications, histories…), also from a visit note — `PHR_MASTER_LIST_WRITE` | needs Open a patient's health record |  | ● | ● | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |
| Patients › Health record (PHR) | See a patient's specimens, the Specimens view and the Rejected flag on lab orders — `SPECIMEN_READ` |  |  | ● | ● | ● |  | ● | ● |  |  |  | ● |  |  |  |  |  |  |  |
| Patients › Health record (PHR) | Collect, add on, receive, reject and edit specimens, and recollect after a rejection — `SPECIMEN_MANAGE` | needs See a patient's specimens, the Specimens view and the Rejected flag on lab orders |  | ● | ● | ● |  | ● |  |  |  |  | ● |  |  |  |  |  |  |  |
| Encounters | Show Encounters in the menu — `VIEW_ENCOUNTERS` |  | ● | ● | ● | ● |  |  | ● |  | ● | ● | ● |  |  |  |  |  |  |  |
| Encounters | Work on encounters: open them editable, add services, labs and orders, edit notes, close, hide or unhide — `SERVICEINSTANCE_CREATE_RECORD` | needs Show Encounters in the menu | ● | ● | ● | ● |  | ● |  | ● |  |  | ● |  |  |  |  |  |  |  |
| Encounters | Record and manage an encounter's payments (records, online payments, terminal, payment links) — `PAYMENT_CREATE_PAYMENTRECORD` |  | ● |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| Services › Services page | Show Services in the menu; read the service catalog — `VIEW_SERVICES` |  | ● | ● | ● | ● |  | ● | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |
| Services › Services page | See test services, and mark a service as test or normal — `VIEW_TEST_SERVICE` |  |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| Services › Service menu (Services page and encounters) | View a service — `SERVICEINSTANCE_ACTION_VIEW` | needs Show Services in the menu or Show Encounters in the menu | ● | ● | ● | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| Services › Service menu (Services page and encounters) | Edit a service — `SERVICEINSTANCE_ACTION_EDIT` | needs Show Services in the menu or Show Encounters in the menu | ● | ● | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| Services › Service menu (Services page and encounters) | Convert to Cash (insurance services in New or Declined; resets to New) — `SERVICEINSTANCE_ACTION_CONVERT_TO_CASH` | needs Edit a service | ● |  | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| Services › Service menu (Services page and encounters) | Convert to Insurance (self-pay services in New) — `SERVICEINSTANCE_ACTION_CONVERT_TO_INSURANCE` | needs Edit a service | ● |  | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| Services › Service menu (Services page and encounters) | Open Visit Summary (when a summary PDF exists) — `SERVICEINSTANCE_ACTION_OPEN_VISIT_SUMMARY` | needs Show Services in the menu or Show Encounters in the menu | ● | ● | ● | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| Services › Service menu (Services page and encounters) | View Order PDFs — `SERVICEINSTANCE_ACTION_VIEW_ORDER_PDFS` | needs Show Services in the menu or Show Encounters in the menu | ● | ● | ● | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| Services › Service menu (Services page and encounters) | View / Edit result details on lab services, and the Orders item — `SERVICEINSTANCE_ACTION_UPDATE_LAB_READING` | needs Show Services in the menu or Show Encounters in the menu | ● | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| Services › Service menu (Services page and encounters) | Pre-Consult — `SERVICEINSTANCE_ACTION_PRE_CONSULT` | needs Show Services in the menu or Show Encounters in the menu |  | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| Services › Service menu (Services page and encounters) | Consult (own notes; other providers' with Approve other providers' notes) — `SERVICEINSTANCE_ACTION_CONSULT` | needs Show Services in the menu or Show Encounters in the menu |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| Services › Service menu (Services page and encounters) | View Visit Note on Complete or Closed services — `SERVICEINSTANCE_ACTION_VIEW_SOAP_NOTE` | needs Show Services in the menu or Show Encounters in the menu | ● | ● | ● | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| Services › Service menu (Services page and encounters) | Share the patient telehealth link (copy, email or text) — `SERVICEINSTANCE_ACTION_SHARE_PATIENT_MEETING_LINK` | needs Show Services in the menu or Show Encounters in the menu | ● |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| Visit Notes › Pages | Open Visit Note Approval — `VIEW_SOAP_NOTE_APPROVAL` |  |  |  |  | ● | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| Visit Notes › Pages | Open Completed Visit Notes — `VIEW_SOAP_NOTE_SIGNED` |  |  |  | ● |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| Visit Notes › Pages | Completed Visit Notes lists every provider's notes, not only yours — `SOAPNOTE_READ_ALL_COMPLETED` | needs Open Completed Visit Notes | ● | ● |  | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| Visit Notes › Pages | Open Visit Note Addendums — `VIEW_SOAP_NOTE_ADDENDUM` | needs Open Visit Note Approval or Open Completed Visit Notes |  |  | ● | ● | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| Visit Notes › Pages | Addendums page lists every user's addendums, not only yours — `SOAPNOTE_READ_ALL_ADDENDUMS` | needs Open Visit Note Addendums |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| Visit Notes › Actions | Sign your own visit notes — `SOAPNOTE_SIGN_RECORD` |  |  |  | ● |  | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| Visit Notes › Actions | Approve your own visit notes (signing also closes them) — `SOAPNOTE_ACTION_APPROVE_OWN` |  |  |  |  | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |
| Visit Notes › Actions | Approve other providers' notes, and open them for Consult — `SOAPNOTE_ACTION_APPROVE_OTHER_PROVIDERS` | needs Approve your own visit notes |  |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| Visit Notes › Actions | Start an addendum on your own closed visit note — `SOAPNOTE_START_ADDENDUM` |  |  |  | ● | ● |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| Visit Notes › Actions | Start an addendum on another provider's closed note — `SOAPNOTE_START_ADDENDUM_ALL_PROVIDERS` | needs Start an addendum on your own closed visit note |  |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| Administration › Pages | Open Administration › Hubs — `VIEW_HUBS` |  |  |  |  |  |  |  | ● | ● |  | ● |  |  |  |  |  |  |  |  |
| Administration › Pages | Open Administration › Clinics — `VIEW_CLINICS` |  |  |  |  |  |  |  | ● | ● |  | ● |  |  |  |  |  |  |  |  |
| Administration › Pages | Open Administration › Insurances — `VIEW_INSURANCES` |  | ● | ● |  |  |  | ● | ● |  |  | ● | ● |  |  |  |  |  |  |  |
| Administration › Pages | Open Administration › Staff — `VIEW_STAFF` |  |  |  |  |  |  |  | ● | ● |  | ● |  |  |  |  |  |  |  |  |
| Administration › Pages | Open Administration › Departments — `VIEW_DEPARTMENTS` |  | ● | ● |  |  |  | ● | ● |  |  | ● | ● |  |  |  |  |  |  |  |
| Administration › Pages | Open Administration › States — `VIEW_STATES` |  | ● | ● |  |  |  | ● | ● |  |  | ● | ● |  |  |  |  |  |  |  |
| Administration › Pages | Open Administration › Cities (and the Settings Cities tab) — `VIEW_CITIES` |  | ● |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| Administration › Pages | Open Administration › Service catalog — `VIEW_SERVICE_CATALOG` | needs Show Services in the menu | ● | ● |  |  |  | ● | ● |  |  | ● | ● |  |  |  |  |  |  |  |
| Administration › Pages | Open Administration › Payment Devices — `VIEW_PAYMENT_DEVICES` |  | ● | ● |  |  |  | ● | ● |  |  | ● | ● |  |  |  |  |  |  |  |
| More | Open More › Order Note (view only) — `VIEW_ORDER_NOTE` | included in Open More › Order Note and edit order-only notes |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| More | Open More › Order Note and edit order-only notes — `EDIT_ORDER_ONLY_NOTE` |  |  |  | ● | ● | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| More | Open More › Official Letter and read letters — `VIEW_OFFICIAL_LETTER` |  | ● |  | ● | ● | ● |  |  |  |  | ● | ● |  |  |  |  |  |  |  |
| More | Edit official letters — `OFFICIALLETTER_UPDATE_RECORD` | needs Open More › Official Letter and read letters | ● |  | ● | ● | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| More | Open More › CPT Pricing — `CPT_PRICING_ACTION_OPEN_PAGE` |  |  |  |  |  |  |  | ● |  | ● |  |  |  |  |  |  |  |  |  |
| More | Edit CPT insurance prices — `EDIT_CPT_INSURANCE_PRICING` | needs Open More › CPT Pricing |  |  |  |  |  |  | ● |  | ● |  |  |  |  |  |  |  |  |  |
| Settings | Open Settings (profile menu); each tab needs its own row — `VIEW_SETTINGS` |  | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| Settings | Tab: System Lab Tests — `SETTINGS_TAB_SYSTEM_LAB_TESTS` | needs Open Settings | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| Settings | Tab: Common Lab Tests — `SETTINGS_TAB_COMMON_LAB_TESTS` | needs Open Settings | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| Settings | Tab: Diagnosis Keywords — `SETTINGS_TAB_DIAGNOSIS_KEYWORDS` | needs Open Settings | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| Settings | Tab: Lab Tests Catalog — `SETTINGS_TAB_GLOBAL_LAB_TESTS` | needs Open Settings | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| Settings | Tab: System Imaging Tests — `SETTINGS_TAB_SYSTEM_IMAGING_TESTS` | needs Open Settings | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| Settings | Tab: System Procedures — `SETTINGS_TAB_SYSTEM_PROCEDURES` | needs Open Settings | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| Settings | Tab: System Vaccinations — `SETTINGS_TAB_SYSTEM_VACCINATIONS` | needs Open Settings | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| Settings | Tab: Results — `SETTINGS_TAB_RESULTS` | needs Open Settings | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| Settings | Tab: CPT Codes — `SETTINGS_TAB_CPT_CODES` | needs Open Settings | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| Settings | Tab: Appointment & service state transitions — `SETTINGS_TAB_APPOINTMENT_STATE_TRANSITIONS` | needs Open Settings | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| Settings | Tab: Visit Note State Transitions — `SETTINGS_TAB_VISIT_NOTE_STATE_TRANSITIONS` | needs Open Settings | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| Settings | Tab: External Providers — `SETTINGS_TAB_EXTERNAL_PROVIDERS` | needs Open Settings | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| Settings | Tab: System Health — `SETTINGS_TAB_SYSTEM_HEALTH` | needs Open Settings | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| Settings | Tab: Fax Testing — `SETTINGS_TAB_FAX_TESTING` | needs Open Settings | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| Settings | Tab: Audit Logs — `AUDITTRACES_READ_RECORD` | needs Open Settings | ● | ● | ● | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| Inbound Fax | Show the Inbound Fax icon and read faxes (view only) — `INCOMINGFAX_READ_RECORD` |  | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| Inventory | Inventory of every hub the user administers — `INVENTORY_ACCESS_ADMINISTERED_HUBS` |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |  |
| Inventory | Inventory of every clinic the user administers — `INVENTORY_ACCESS_ADMINISTERED_CLINICS` |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |
| Whole app | View only: block every save, send and delete; hide Administration — `AUDIT_READ_ONLY_ACCESS` | **Restriction** (ticking takes capability away) |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| Whole app | See test patients and staff; convert a patient to or from test — `VIEW_TEST_USER` |  |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| **Total shown** | 89 rows | | 54 | 50 | 53 | 54 | 13 | 30 | 39 | 33 | 16 | 47 | 45 | 0 | 0 | 0 | 2 | 0 | 0 | 0 |

## 6. Full permission catalogue × roles (218 permissions)


Grouped by the backend `permissionGroup`; "(UI)" marks the 89 that appear in the Permission Matrix screen.
Descriptions are the stored ones (what the Permissions page shows), truncated at ~140 characters. SA column =
explicit grants of the `SUPER_ADMIN` role (it bypasses `hasPermission` anyway). Five permissions are granted to
no role: `12`, `CLINIC_ACCESS_ALL_CLINICS`, `EXPORT_TENANT_EHI`, `MERGE_PATIENTS`, `SOAPNOTE_READ_ALL_ADDENDUMS`.

| Group | `CODE` | Description (Permission table) | SA | Rec | RN | HCP | Sup | Note | Lab | CA | HA | Bill | Aud | Test | InvA | InvM | RAU | Pat | T1 | T2 | X12 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| DASHBOARD | `CPT_PRICING_ACTION_OPEN_PAGE` (UI) | Open the CPT Pricing page (insurance price list). |  |  |  |  |  |  |  | ● |  | ● |  |  |  |  |  |  |  |  |  |
| DASHBOARD | `INCOMINGFAX_READ_RECORD` (UI) | Show the Inbound Fax icon (with its unread badge) and read the selected clinic's faxes. |  | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| DASHBOARD | `INCOMINGFAX_UPDATE_RECORD` | Permission to update incoming fax records |  | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| DASHBOARD | `INCOMINGFAX_WRITE_RECORD` | Permission to write incoming fax records |  | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| DASHBOARD | `REPORTS_VIEW_REPORTS` | Permission to view reports |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |
| DASHBOARD | `REPORT_GENERATE_APPOINTMENT_STATUS` (UI) | Generate and see the Appointment Status report. |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| DASHBOARD | `REPORT_GENERATE_CDS` (UI) | Generate and see the CDS report. |  |  |  |  | ● |  |  | ● | ● | ● |  |  |  |  |  |  |  |  |  |
| DASHBOARD | `REPORT_GENERATE_LEAD_SOURCE` (UI) | Generate and see the Patient Lead Source report. |  |  |  |  | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| DASHBOARD | `REPORT_GENERATE_PAYMENT_RECONCILIATION` (UI) | Generate and see the Payment Reconciliation report. |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| DASHBOARD | `VIEW_DASHBOARD` (UI) | Show Dashboard in the menu and open the KPI dashboard. | ● | ● | ● |  | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| DASHBOARD | `VIEW_REPORTS` (UI) | Open Reports. Each report type has its own permission to generate and see it. | ● |  |  |  | ● | ● |  | ● | ● | ● | ● |  |  |  |  |  |  |  |  |
| APPOINTMENT | `APPOINTMENT_CREATE` (UI) | Book appointments and register a patient from the Appointments toolbar. With it (or Edit appointments) the scheduling page and availabili… | ● | ● | ● | ● | ● |  |  |  | ● |  |  | ● |  |  |  |  |  |  |  |
| APPOINTMENT | `APPOINTMENT_CREATE_PAYMENT` | Permission to create appointment payments | ● | ● | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |
| APPOINTMENT | `APPOINTMENT_CREATE_WAITING_LIST` | Permission to create waiting list entries | ● | ● | ● | ● | ● |  |  | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| APPOINTMENT | `APPOINTMENT_GENERATE_APPOINTMENTCLAIM` | Permission to generate appointment claims | ● | ● | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |
| APPOINTMENT | `APPOINTMENT_NOTES_ACCESS` (UI) | Add and resolve appointment notes. Anyone who opens Appointments can read them. |  | ● | ● | ● | ● | ● |  |  |  | ● | ● | ● |  |  |  |  |  |  |  |
| APPOINTMENT | `APPOINTMENT_READ` | Load appointments: the calendar, the booking and reschedule dialogs, and a patient's appointment history. | ● | ● | ● | ● | ● |  | ● | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |
| APPOINTMENT | `APPOINTMENT_READ_PAYMENT` | Permission to read appointment payment history | ● | ● | ● | ● | ● |  |  | ● |  |  | ● |  |  |  |  |  |  |  |  |
| APPOINTMENT | `APPOINTMENT_READ_SOAP_NOTE` | Look up an appointment's visit note: the encounter dialog, and the service menu's visit-note and telehealth-link items. | ● | ● | ● | ● | ● |  |  | ● |  |  | ● |  |  |  |  |  |  |  |  |
| APPOINTMENT | `APPOINTMENT_READ_WAITINGLIST` | Permission to read the waiting list | ● | ● | ● | ● | ● |  |  | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |
| APPOINTMENT | `APPOINTMENT_UPDATE_APPOINTMENT` (UI) | Edit, reschedule, cancel or mark no-show on appointments. | ● | ● | ● | ● | ● |  |  |  | ● |  |  | ● |  |  |  |  |  |  |  |
| APPOINTMENT | `APPOINTMENT_UPDATE_WAITING_LIST` | Permission to update waiting list entries | ● | ● | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |
| APPOINTMENT | `DOCTORSCHEDULE_READ_SCHEDULE` | Load providers' working hours: the Appointments calendar, Availability and booking. | ● | ● | ● | ● | ● |  | ● | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |
| APPOINTMENT | `SERVICEINSTANCE_ACTION_CONSULT` (UI) | Menu: Consult on consultations that are Confirmed or In Progress — your own notes, or anyone's with Approve other providers' notes. |  |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| APPOINTMENT | `SERVICEINSTANCE_ACTION_CONVERT_TO_CASH` (UI) | Menu: Convert to Cash on insurance-paid services in New or Declined; the service goes back to New. |  | ● |  | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| APPOINTMENT | `SERVICEINSTANCE_ACTION_CONVERT_TO_INSURANCE` (UI) | Menu: Convert to Insurance on self-pay services in New. |  | ● |  | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| APPOINTMENT | `SERVICEINSTANCE_ACTION_EDIT` (UI) | Menu: Edit — change and save a service, in every state. |  | ● | ● | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| APPOINTMENT | `SERVICEINSTANCE_ACTION_OPEN_VISIT_SUMMARY` (UI) | Menu: Open Visit Summary on consultations whose plan is finalized, Complete or Closed, when a summary PDF exists. |  | ● | ● | ● | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| APPOINTMENT | `SERVICEINSTANCE_ACTION_PRE_CONSULT` (UI) | Menu: Pre-Consult on consultations that are Confirmed or In Progress, until the consult starts. |  |  | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| APPOINTMENT | `SERVICEINSTANCE_ACTION_SHARE_PATIENT_MEETING_LINK` (UI) | Menu: Share Patient Telehealth Link (copy, email or text) on virtual consultations that are New, Confirmed or In Progress. |  | ● |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| APPOINTMENT | `SERVICEINSTANCE_ACTION_UPDATE_LAB_READING` (UI) | Menu: Update Reading on lab services (Confirmed, In Progress or Complete) and Orders on any service with an appointment. |  | ● | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| APPOINTMENT | `SERVICEINSTANCE_ACTION_VIEW` (UI) | Menu: View — open a service read-only, in every state. |  | ● | ● | ● | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| APPOINTMENT | `SERVICEINSTANCE_ACTION_VIEW_ORDER_PDFS` (UI) | Menu: View Order PDFs on consultations with orders whose plan is finalized, Complete or Closed. |  | ● | ● | ● | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| APPOINTMENT | `SERVICEINSTANCE_ACTION_VIEW_SOAP_NOTE` (UI) | Menu: View Visit Note on Complete or Closed services; read-only unless it is your note. |  | ● | ● | ● | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| APPOINTMENT | `SERVICEINSTANCE_ACTION_VIEW_SOAP_NOTE_IN_PROGRESS` | Menu: View Visit Note while the service is Confirmed or In Progress, once the plan is finalized. |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| APPOINTMENT | `VIEW_APPOINTMENTS` (UI) | Show Appointments in the menu and read appointment notes. | ● | ● | ● | ● | ● |  |  | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |
| AVAILABILITY | `APPOINTMENT_MANAGE_ALL_PROVIDERS` (UI) | Edit every provider's availability (without it: own hours only; staff without a provider record: none). A provider without it opens on th… |  | ● | ● |  | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| AVAILABILITY | `DOCTORSCHEDULE_CREATE_SCHEDULE` (UI) | Edit availability: add, change and delete hours on the Availability page and with the Add-hours tools on the Appointments calendar. Own h… | ● | ● | ● | ● | ● |  |  | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| AVAILABILITY | `VIEW_AVAILABILITY` (UI) | Show Availability in the menu and see providers' hours. Adding or changing hours needs Edit availability. | ● | ● |  | ● |  |  |  |  |  |  | ● | ● |  |  |  |  |  |  |  |
| PATIENT | `CARE_PLAN_MANAGE` | Create and update patient care plans and goals. |  |  | ● | ● | ● |  |  | ● |  |  |  | ● |  |  |  |  | ● | ● |  |
| PATIENT | `CARE_PLAN_READ` | View patient care plans and goals. |  | ● | ● | ● | ● |  | ● | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |
| PATIENT | `EXPORT_PATIENT_EHI` | Export the electronic health information of one or more selected patients. |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| PATIENT | `INSURANCE_INFO_READ` | Permission to read patient insurance information |  | ● | ● | ● | ● |  | ● | ● | ● | ● | ● | ● |  |  |  | ● |  |  |  |
| PATIENT | `MERGE_PATIENTS` | Permission to merge patient records |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| PATIENT | `PATIENTS_ACTION_ADD_EXTERNAL_RESULTS` (UI) | Patient list: add external lab results to a patient. |  |  | ● | ● |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| PATIENT | `PATIENTS_ACTION_BILLING_REPORT` (UI) | Patient list: open a patient's billing report (payment history). |  | ● |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| PATIENT | `PATIENTS_ACTION_SEND_ACTIVATION_LINK` (UI) | Patient list: send (email or text) or generate the patient's activation link. Shown only together with Resend the registration email, whi… |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| PATIENT | `PATIENTS_CREATE_PATIENT` (UI) | Register and edit patients. | ● | ● | ● | ● | ● |  |  |  |  |  |  | ● |  |  |  | ● |  |  |  |
| PATIENT | `PATIENTS_DELETE_PATIENT` | Permission to delete patients | ● |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |  |
| PATIENT | `PATIENTS_MERGE_PATIENTLINKS` | Permission to merge patient links | ● |  | ● |  |  |  |  | ● | ● |  |  |  |  |  |  |  |  |  |  |
| PATIENT | `PATIENTS_READ_ALL_CLINICS` (UI) | The patient list shows patients of every clinic, not only the selected one. |  |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |
| PATIENT | `PATIENTS_READ_PATIENTS` | List and search patients: the patient list and every patient picker (booking, encounters, letters). | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |  |  |  | ● |  |  |  |
| PATIENT | `PATIENTS_SEND_PATIENTREGISTRATION` (UI) | Resend the registration email from the patient list. The activation-link actions rely on it too. | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |
| PATIENT | `PATIENTS_UPDATE_VISITINSURANCESNAPSHOT` | Permission to update visit insurance snapshot | ● | ● | ● | ● | ● | ● |  | ● | ● | ● |  | ● |  |  |  |  |  |  |  |
| PATIENT | `PATIENT_REPORT_REVIEW_ALL_ORDERS` (UI) | Review every patient-submitted report of the clinic, whoever ordered it. |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| PATIENT | `PATIENT_REPORT_REVIEW_OWN_ORDERS` (UI) | Review patient-submitted reports linked to the user's own orders, plus external and unlinked ones. |  |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| PATIENT | `PHR_ACCESS` (UI) | Open a patient's health record (PHR) from every View PHR entry point and read it: record, vitals, visit notes and orders, including Add E… |  | ● | ● | ● | ● | ● |  |  |  | ● | ● |  |  |  |  |  |  |  |  |
| PATIENT | `PHR_MASTER_LIST_WRITE` (UI) | Add, edit and remove entries in the PHR master lists (allergies, medications, problems, histories, screenings, vaccinations). |  |  | ● | ● | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |
| PATIENT | `UPDATE_PATIENT_STATUS` (UI) | Show inactive patients and the status column in the patient list. With Register and edit patients, the list menu also offers Convert to A… |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| PATIENT | `VIEW_PATIENTS` (UI) | Show Patients in the menu. | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |
| PATIENT | `VIEW_TEST_USER` (UI) | See test patients and test staff in lists (hidden from everyone else), and convert a patient to test or normal. | ● |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| CONSULTATION | `CARE_DIRECTIVE_MANAGE` | Record patient care directives. |  |  |  | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| CONSULTATION | `CARE_DIRECTIVE_READ` | Read patient care directives. |  |  | ● | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| CONSULTATION | `EDIT_ORDER_ONLY_NOTE` (UI) | Open More › Order Note and edit order-only notes. | ● |  |  | ● | ● | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| CONSULTATION | `OFFICIALLETTER_CREATE_RECORD` | Permission to create official letters |  | ● |  | ● | ● | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| CONSULTATION | `OFFICIALLETTER_SEND_EMAIL_RECORD` | Permission to send official letters via email |  | ● |  | ● | ● | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| CONSULTATION | `OFFICIALLETTER_SIGN_RECORD` | Permission to sign official letters |  | ● |  | ● | ● | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| CONSULTATION | `OFFICIALLETTER_UPDATE_RECORD` (UI) | Edit official letters on the Official Letter page. |  | ● |  | ● | ● | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| CONSULTATION | `ORDERNOTE_CREATE_RECORD` | Permission to create order notes |  |  |  | ● | ● | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| CONSULTATION | `SOAPNOTE_ACTION_APPROVE_OTHER_PROVIDERS` (UI) | Approve visit notes written by other providers, and open their notes for Consult or editing (without it: own notes only). |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| CONSULTATION | `SOAPNOTE_ACTION_APPROVE_OWN` (UI) | Approve your own signed visit notes, on the note or on the Visit Note Approval page; signing your own note also approves and closes it. |  |  |  |  | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |
| CONSULTATION | `SOAPNOTE_EDIT_PROVIDER_FIELDS` | Show the Favorites pickers in the Assessment and Plan sections of a visit note. |  |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| CONSULTATION | `SOAPNOTE_READ_ALL_ADDENDUMS` (UI) | See the addendum history of every user, not only your own. |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| CONSULTATION | `SOAPNOTE_READ_ALL_COMPLETED` (UI) | Completed Visit Notes lists every provider's notes, not only yours. |  | ● | ● |  | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| CONSULTATION | `SOAPNOTE_READ_RECORD` | Open a visit note: Pre-Consult, Consult and the completed-notes lists. PHR access opens notes too. |  | ● | ● | ● | ● | ● |  |  |  |  | ● | ● |  |  |  |  |  |  |  |
| CONSULTATION | `SOAPNOTE_SIGN_RECORD` (UI) | Sign your own completed visit notes. |  |  |  | ● |  | ● |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| CONSULTATION | `SOAPNOTE_START_ADDENDUM` (UI) | Start an addendum on your own closed visit note. |  |  |  | ● | ● |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| CONSULTATION | `SOAPNOTE_START_ADDENDUM_ALL_PROVIDERS` (UI) | Start an addendum on another provider's closed visit note. Super admin does not get this automatically. |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| CONSULTATION | `SPECIMEN_MANAGE` (UI) | Create and update patient laboratory specimens. |  |  | ● | ● | ● |  | ● |  |  |  |  | ● |  |  |  |  |  |  |  |
| CONSULTATION | `SPECIMEN_READ` (UI) | Read patient laboratory specimens. |  |  | ● | ● | ● |  | ● | ● |  |  |  | ● |  |  |  |  |  |  |  |
| CONSULTATION | `VIEW_ENCOUNTERS` (UI) | Show Encounters in the menu. | ● | ● | ● | ● | ● |  |  | ● |  | ● | ● | ● |  |  |  |  |  |  |  |
| CONSULTATION | `VIEW_OFFICIAL_LETTER` (UI) | Open More › Official Letter and read official letters. | ● | ● |  | ● | ● | ● |  |  |  |  | ● | ● |  |  |  |  |  |  |  |
| CONSULTATION | `VIEW_ORDER_NOTE` (UI) | Open the Order Note page without editing (editors open it through Edit order-only notes). |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| CONSULTATION | `VIEW_SOAP_NOTE` | Permission to view SOAP notes | ● |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| CONSULTATION | `VIEW_SOAP_NOTE_ADDENDUM` (UI) | See the Visit Note Addendums page. |  |  |  | ● | ● | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| CONSULTATION | `VIEW_SOAP_NOTE_APPROVAL` (UI) | Open Visit Note Approval (under Visit Notes). Approving still needs Approve visit notes. | ● |  |  |  | ● | ● |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| CONSULTATION | `VIEW_SOAP_NOTE_SIGNED` (UI) | See the Completed Visit Notes page. | ● |  |  | ● |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| CONSULTATION | `VISIT_CREATE_RECORD` | Permission to create visit records | ● | ● | ● | ● | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| CONSULTATION | `VISIT_READ_RECORD` | Load encounters wherever the encounter dialog opens: Encounters, the inbox, order notes and official letters. | ● | ● | ● | ● | ● |  | ● | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |
| CLINIC | `12` | 21 |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| CLINIC | `CLINIC_ACCESS_ALL_CLINICS` | Work across all clinics: the clinic switcher offers "All clinics" and lists show every clinic. |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| CLINIC | `CLINIC_READ_CLINIC` | List clinics: the Clinics page and every clinic picker (patient, staff, user and payment-device forms). |  | ● | ● | ● | ● |  |  | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| CLINIC | `SERVICEINSTANCE_CREATE_RECORD` (UI) | Work on encounters: open them editable, add services, labs and orders, edit notes, Close Encounter, hide or unhide empty ones. Without it… |  | ● | ● | ● | ● |  | ● |  | ● |  |  | ● |  |  |  |  |  |  |  |
| CLINIC | `SERVICEINSTANCE_READ_RECORD` | Load services: the Services page, the services inside an encounter, booking and the visit-note lists. |  | ● | ● | ● | ● |  | ● | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |
| CLINIC | `SERVICEINSTANCE_UPDATE_RECORD` | Permission to update service instance records |  | ● | ● | ● | ● |  |  | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| CLINIC | `VIEW_CITIES` (UI) | Show Administration › Cities and the Cities tab in Settings. | ● | ● |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| CLINIC | `VIEW_CLINICS` (UI) | Show Administration › Clinics. | ● |  |  |  |  |  |  | ● | ● |  | ● |  |  |  |  |  |  |  |  |
| CLINIC | `VIEW_SERVICES` (UI) | Show Services in the menu and read the service catalog (booking, the add-service dialog, Administration › Service catalog). | ● | ● | ● | ● | ● |  | ● | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |
| CLINIC | `VIEW_TEST_SERVICE` (UI) | See test services and everything booked on them (hidden from everyone else), and mark a catalog service as test or normal. | ● |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |
| HUB | `VIEW_HUBS` (UI) | Show Administration › Hubs. | ● |  |  |  |  |  |  | ● | ● |  | ● |  |  |  |  |  |  |  |  |
| EMPLOYEE | `DOCTOR_READ` | Permission to read doctor records |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |
| EMPLOYEE | `USER_READ` | Permission to read user data | ● | ● |  | ● | ● | ● |  | ● | ● |  | ● | ● | ● | ● |  |  |  |  |  |
| EMPLOYEE | `USER_UPDATE` | Permission to update user data | ● |  |  |  |  |  |  | ● | ● |  |  |  |  |  |  |  |  |  |  |
| EMPLOYEE | `VIEW_CONSULTANTS` | Permission to view consultants | ● |  |  |  |  |  |  | ● | ● |  | ● |  |  |  |  |  |  |  |  |
| STAFF | `VIEW_STAFF` (UI) | Show Administration › Staff. | ● |  |  |  |  |  |  | ● | ● |  | ● |  |  |  |  |  |  |  |  |
| USER | `AUDIT_READ_ONLY_ACCESS` (UI) | Restriction: the user can only view — every save, send and delete is blocked, and the Administration menu is hidden. |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |
| SETTINGS | `AUDITTRACES_READ_RECORD` (UI) | Settings: show the Audit Logs tab and read the audit trail. | ● | ● | ● | ● | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `CITIES_CREATE_RECORD` | Permission to create city records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `CITIES_UPDATE_RECORD` | Permission to update city records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `CLINIC_CREATE_RECORD` | Permission to create clinics |  |  |  |  |  |  |  | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `CLINIC_UPDATE_RECORD` | Permission to update clinics |  |  |  |  |  |  |  | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `COMMONLABORDER_CREATE_RECORD` | Permission to create common lab order records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `COMMONLABORDER_DELETE_RECORD` | Permission to delete common lab order records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `COMMONLABORDER_UPDATE_RECORD` | Permission to update common lab order records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `CPTCODE_CREATE_RECORD` | Permission to create CPT code records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `CPTCODE_UPDATE_RECORD` | Permission to update CPT code records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `DEPARMENT_CREATE_RECORD` | Permission to create departments |  |  |  |  |  |  |  | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `DEPARMENT_UPDATE_RECORD` | Permission to update departments |  |  |  |  |  |  |  | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `DIAGNOSISSEARCHKEYWORD_CREATE_RECORD` | Add diagnosis search keywords. | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `DIAGNOSISSEARCHKEYWORD_DELETE_RECORD` | Delete diagnosis search keywords. | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `DIAGNOSISSEARCHKEYWORD_UPDATE_RECORD` | Edit diagnosis search keywords. | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `EDIT_CPT_INSURANCE_PRICING` (UI) | Add, change and remove prices on the CPT Pricing page. | ● |  |  |  |  |  |  | ● |  | ● |  |  |  |  |  |  |  |  |  |
| SETTINGS | `EMPLOYEE_CREATE_RECORD` | Permission to create staff records |  |  |  |  |  |  |  | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `EMPLOYEE_UPDATE_RECORD` | Permission to update staff records |  |  |  |  |  |  |  | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `EXPORT_TENANT_EHI` | Settings: export the electronic health information of every patient in the tenant. |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |  |
| SETTINGS | `EXTERNALPROVIDER_CREATE_RECORD` | Permission to create external provider records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `EXTERNALPROVIDER_DELETE_RECORD` | Permission to delete external provider records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `EXTERNALPROVIDER_UPDATE_RECORD` | Permission to update external provider records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `GLOBALLABTESTCATALOG_UPDATE_RECORD` | Permission to update global lab test catalog records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `HUB_CREATE_RECORD` | Permission to create hubs |  |  |  |  |  |  |  | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `HUB_UPDATE_RECORD` | Permission to update hubs |  |  |  |  |  |  |  | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `ORDERABLE_CREATE_RECORD` | Permission to create orderable records | ● | ● | ● | ● | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `ORDERABLE_UPDATE_RECORD` | Permission to update orderable records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `PAYMENTDEVICE_CREATE_RECORD` | Permission to create payment devices |  |  |  |  |  |  |  | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `PAYMENTDEVICE_UPDATE_RECORD` | Permission to update payment devices |  |  |  |  |  |  |  | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `PAYMENT_CREATE_PAYMENTRECORD` (UI) | Record and manage an encounter's payments: add, edit and delete payment records; create, cancel and delete online payments, send them to … | ● | ● |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |
| SETTINGS | `PAYMENT_READ_PAYMENTRECORD` | View an encounter's payments: payment records and online payments. | ● | ● | ● | ● | ● |  | ● | ● | ● | ● | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `RESULTABLE_CREATE_RECORD` | Permission to create resultable records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `RESULTABLE_UPDATE_RECORD` | Permission to update resultable records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `SERVICEINSTANCESTATETRANSITION_CREATE_RECORD` | Permission to create service instance state transition records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `SERVICEINSTANCESTATETRANSITION_DELETE_RECORD` | Permission to delete service instance state transition records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `SERVICEINSTANCESTATETRANSITION_UPDATE_RECORD` | Permission to update service instance state transition records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `SERVICE_CREATE_RECORD` | Permission to create services |  |  |  |  |  |  |  | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `SERVICE_UPDATE_RECORD` | Permission to update services |  |  |  |  |  |  |  | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `SETTINGS_TAB_APPOINTMENT_STATE_TRANSITIONS` (UI) | Settings: show the Appointment & service state transitions tab and read the transition history. |  | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `SETTINGS_TAB_COMMON_LAB_TESTS` (UI) | Settings: show the Common Lab Tests tab. |  | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `SETTINGS_TAB_CPT_CODES` (UI) | Settings: show the CPT Codes tab. |  | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `SETTINGS_TAB_DIAGNOSIS_KEYWORDS` (UI) | Settings: show the Diagnosis Keywords tab. |  | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `SETTINGS_TAB_EXTERNAL_PROVIDERS` (UI) | Settings: show the External Providers tab. |  | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `SETTINGS_TAB_FAX_TESTING` (UI) | Settings: show the Fax Testing tab. |  | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `SETTINGS_TAB_GLOBAL_LAB_TESTS` (UI) | Settings: show the Global Lab Tests tab and read the global lab test catalog. |  | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `SETTINGS_TAB_RESULTS` (UI) | Settings: show the Results tab and read results. Also lets the visit note load its objective results (as PHR access does). |  | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `SETTINGS_TAB_SYSTEM_HEALTH` (UI) | Settings: show the System Health tab. |  | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `SETTINGS_TAB_SYSTEM_IMAGING_TESTS` (UI) | Settings: show the System Imaging Tests tab. |  | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `SETTINGS_TAB_SYSTEM_LAB_TESTS` (UI) | Settings: show the System Lab Tests tab. |  | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `SETTINGS_TAB_SYSTEM_PROCEDURES` (UI) | Settings: show the System Procedures tab. |  | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `SETTINGS_TAB_SYSTEM_VACCINATIONS` (UI) | Settings: show the System Vaccinations tab. |  | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `SETTINGS_TAB_VISIT_NOTE_STATE_TRANSITIONS` (UI) | Settings: show the Visit Note State Transitions tab and read the transition history. |  | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `SOAPNOTESTATETRANSITION_CREATE_RECORD` | Permission to create soap note state transition records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `SOAPNOTESTATETRANSITION_DELETE_RECORD` | Permission to delete soap note state transition records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `SOAPNOTESTATETRANSITION_UPDATE_RECORD` | Permission to update soap note state transition records | ● | ● | ● |  | ● |  | ● | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `STATES_CREATE_RECORD` | Permission to create states |  |  |  |  |  |  |  | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `STATES_UPDATE_RECORD` | Permission to update states |  |  |  |  |  |  |  | ● | ● |  |  | ● |  |  |  |  |  |  |  |
| SETTINGS | `VIEW_DEPARTMENTS` (UI) | Open the Departments page. |  | ● | ● |  |  |  | ● | ● |  |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `VIEW_INSURANCES` (UI) | Open the Insurances page. |  | ● | ● |  |  |  | ● | ● |  |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `VIEW_PAYMENT_DEVICES` (UI) | Open the Payment Devices page. |  | ● | ● |  |  |  | ● | ● |  |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `VIEW_SERVICE_CATALOG` (UI) | Open the Service catalog page (Administration). |  | ● | ● |  |  |  | ● | ● |  |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `VIEW_SETTINGS` (UI) | Open the Settings page (profile menu). Each tab has its own permission; without one the page is empty. | ● | ● | ● | ● | ● |  | ● | ● | ● |  | ● | ● |  |  |  |  |  |  |  |
| SETTINGS | `VIEW_STATES` (UI) | Open the States page. |  | ● | ● |  |  |  | ● | ● |  |  | ● | ● |  |  |  |  |  |  |  |
| INVENTORY | `INVENTORY_ACCESS_ADMINISTERED_CLINICS` (UI) | Inventory: also access every clinic the user administers. |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |  |  |
| INVENTORY | `INVENTORY_ACCESS_ADMINISTERED_HUBS` (UI) | Inventory: also access every hub (and its clinics) the user administers. |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |  |  |  |  |
| INVENTORY | `INV_CREATE_BRANDS` | Create brands |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_CREATE_CATEGORIES` | Create categories |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_CREATE_ITEM_DEFINITIONS` | Create item definitions |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_CREATE_PURCHASE_ORDERS` | Create purchase orders |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_CREATE_RECEIVED_ORDERS` | Create received orders |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_CREATE_SALES` | Create sales/complete billing |  |  |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |
| INVENTORY | `INV_CREATE_SUPPLIERS` | Create suppliers |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_CREATE_TRACKABLE_ITEMS` | Add items to inventory |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_CREATE_TRANSFERS` | Create transfers |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_CREATE_UNITS` | Create units |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_CREATE_UNIT_HIERARCHIES` | Create unit hierarchies |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_DELETE_BRANDS` | Delete brands |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_DELETE_CATEGORIES` | Delete categories |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_DELETE_ITEM_DEFINITIONS` | Delete item definitions |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_DELETE_SUPPLIERS` | Delete suppliers |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_DELETE_TRACKABLE_ITEMS` | Remove items from inventory |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_DELETE_UNITS` | Delete units |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_DELETE_UNIT_HIERARCHIES` | Delete unit hierarchies |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_MANAGE_CART` | Add/remove items from cart |  |  |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |  |  |
| INVENTORY | `INV_SEND_PURCHASE_ORDERS` | Send purchase orders to suppliers |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_UPDATE_BRANDS` | Update brands |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_UPDATE_CATEGORIES` | Update categories |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_UPDATE_ITEM_DEFINITIONS` | Update item definitions |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_UPDATE_PURCHASE_ORDERS` | Update purchase orders |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_UPDATE_RECEIVED_ORDERS` | Update received orders |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_UPDATE_SUPPLIERS` | Update suppliers |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_UPDATE_TRACKABLE_ITEMS` | Update inventory items |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_UPDATE_UNITS` | Update units |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_UPDATE_UNIT_HIERARCHIES` | Update unit hierarchies |  |  |  |  |  |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_VIEW_BRANDS` | View brands |  |  |  |  |  |  |  |  |  |  | ● |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_VIEW_CATEGORIES` | View categories |  |  |  |  |  |  |  |  |  |  | ● |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_VIEW_ITEM_DEFINITIONS` | View item definitions |  |  |  |  |  |  |  |  |  |  | ● |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_VIEW_MEDICINES` | View medicines/inventory for sale |  |  |  |  |  |  |  |  |  |  | ● |  | ● |  |  |  |  |  |  |
| INVENTORY | `INV_VIEW_PURCHASE_ORDERS` | View purchase orders |  |  |  |  |  |  |  |  |  |  | ● |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_VIEW_RECEIVED_ORDERS` | View received orders |  |  |  |  |  |  |  |  |  |  | ● |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_VIEW_SUPPLIERS` | View suppliers |  |  |  |  |  |  |  |  |  |  | ● |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_VIEW_TRACKABLE_ITEMS` | View current inventory |  |  |  |  |  |  |  |  |  |  | ● |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_VIEW_TRANSFERS` | View transfer history |  |  |  |  |  |  |  |  |  |  | ● |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_VIEW_UNITS` | View units |  |  |  |  |  |  |  |  |  |  | ● |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_VIEW_UNIT_HIERARCHIES` | View unit hierarchies |  |  |  |  |  |  |  |  |  |  | ● |  | ● | ● |  |  |  |  |  |
| INVENTORY | `INV_VIEW_USER_STATS` | View user inventory statistics |  |  |  |  |  |  |  |  |  |  | ● |  | ● | ● |  |  |  |  |  |
| RPM_AI | `RPM_AI_COMPUTE_SCORES` | Trigger EWS and Triage score computation |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |
| RPM_AI | `RPM_AI_MANAGE_ASSIGNMENTS` | Assign/reassign patients to nurses/providers |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |
| RPM_AI | `RPM_AI_MANAGE_ESCALATION` | Escalate or de-escalate patients |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |
| RPM_AI | `RPM_AI_VIEW_DASHBOARD` | Open the RPM AI dashboard and chatbot. |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |
| RPM_AI | `RPM_AI_VIEW_PATIENTS` | View RPM patient list |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |
| RPM_AI | `RPM_AI_VIEW_SCORES` | View EWS and Triage scores |  |  |  |  |  |  |  |  |  |  |  |  |  |  | ● |  |  |  |  |
| **Total** | 218 | | 70 | 106 | 101 | 85 | 109 | 23 | 65 | 103 | 92 | 28 | 78 | 106 | 42 | 39 | 6 | 4 | 1 | 1 | 0 |
