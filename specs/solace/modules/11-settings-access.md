# Settings, roles and permissions, service catalog, CPT pricing, system configuration

> Part of the SOLACE Clinic spec ([README](../README.md)). Written from a look-only exploration of the reference app (28 Oct 2026); *(from code)* = read from its front-end code, *(inferred)* = an action not executed.

> Group slug `settings-access`. Sources: guarded browser sessions (SA = Super Admin, RC = Receptionist,
> MA = Medical Assistant / `NURSE_RN`, HP = Healthcare Provider), GET-only API reads
> (`/role`, `/role/permission-matrix`, `/permission`, …) and the compiled Angular bundle.
> *(observed)* = seen in the running app; *(from code)* = read in the bundle; *(inferred)* = deduced.
> No write was ever sent: every "what happens on save" below is from code.

## Overview

This group is the **back office of the reference app**: everything an administrator configures once and every
clinician then works inside.

- **Access control.** 19 roles (4 system-critical, 11 functional, 1 patient-facing, 3 junk/test) × 218 backend
  permissions. Roles are edited in a drawer with a flat 218-item multi-select (`/dashboard/roles`); the
  **Permission Matrix** (Settings tab, Super Admin only) is a newer, read-only, module-grouped view of 89
  UI-relevant permissions × roles with dependency hints ("Needs …", "Included in …", "No effect"); **User
  Permissions** (same component in "users" mode) grants *extra* per-user permissions on top of roles. Role
  permissions travel in the JWT, so **changes apply at the user's next sign-in**.
- **Settings shell** (`/dashboard/settings`): a left list of up to 27 "tabs", each a full admin tool:
  clinical code sets (system lab / imaging / procedure / vaccination orderables, global lab catalog, results and
  result option sets, CPT codes, diagnosis keywords, common-lab requisition layout, custom-added lab tests review
  queue), audit/state-transition histories, integrations health (System Health, Fax Testing), AI model registry
  and AI usage analytics, EHI export (ONC §170.315(b)(10)), clinic holidays, product-wide UI defaults, cities,
  notification delivery log, developer tools.
- **Service catalog** (`/dashboard/service`): the sellable services (Sick Visit, Well Visit, lab services …) with
  their type, price, duration, linked orderable and billing (CPT) code.
- **CPT insurance pricing** (`/dashboard/cpt-insurance-pricing`): CPT × insurance-payer price grid.

**Who uses it.** Almost exclusively Super Admin. But because route and tab gating is permission-based (not
role-based) and the receptionist/nurse/provider roles were granted `VIEW_SETTINGS` + all 14 `SETTINGS_TAB_*`
keys, those roles also see most code-set tabs and can open the Roles and Permissions pages (see §Access model).

**Connections.** Orderables/results/option sets feed the visit note's orders & results (visit-note group);
the service catalog and CPT codes feed encounters/service instances and billing (encounters, billing groups);
the state-transition tabs are read-only histories of the appointment/service-instance and visit-note state
machines owned by the scheduling and visit-note groups; Diagnosis Keywords drive the diagnosis search in the
visit note; Common Lab Tests define the quick-pick lab requisition; External Providers feed referral orders;
Clinic Holidays block scheduling; AI Models drive every AI feature (pre-consult, assessment, differential…).

## Screen inventory

Legend: ✔ sees it · ✖ redirected / hidden · (p) = partially (some actions hidden or will fail server-side).

| Screen | Route / how to open | SA | RC | MA | HP | Kind |
|---|---|---|---|---|---|---|
| Roles | `/dashboard/roles` (no menu entry found; URL only) | ✔ | ✔ (list + Add Role visible, *observed*) | ✔(p) | ✔(p) | page |
| Add / Edit Role | Roles › "Add Role" / row click › Edit | ✔ | (p) | (p) | (p) | centered "drawer" modal |
| Permissions | `/dashboard/permissions` (URL only) | ✔ | (p) opens, API says "Super admin only" | (p) same *(inferred)* | (p) same *(inferred)* | page (read-only table) |
| Settings shell | `/dashboard/settings` (profile menu › Settings); `/dashboard/settings/roles\|services\|departments\|permissions` all land on the shell's first tab | ✔ 27 tabs | ✔ 18 tabs | ✔ 17 tabs | ✔ 17 tabs | page with left tab list |
| System Lab / Imaging / Procedures / Vaccinations | Settings tabs 1, 5, 6, 7 | ✔ | ✔ | ✔ | ✔ | tab (table + drawer form) |
| Orderable drawer (+ resultables panel, system lab / procedure pickers) | "Add System …" / row › Edit | ✔ | (p) | (p) | (p) | large centred modal ("drawer") |
| Common Lab Tests | tab 2 | ✔ | ✔ | ✔ | ✔ | tab (requisition canvas) |
| New/Edit Lab Group dialog · Add Lab Order dialog | tab 2 buttons | ✔ | (p) | (p) | (p) | dialog |
| Diagnosis Keywords (+ add/edit dialog) | tab 3 | ✔ | ✔ | ✔ | ✔ | tab |
| Lab Tests Catalog (global) (+ LabCorp code dialog) | tab 4 | ✔ | ✔ | ✔ | ✔ | tab |
| Results (resultables) (+ result drawer) | tab 8 | ✔ | ✔ | ✔ | ✔ | tab |
| Result Option Sets (+ option-set dialog) | tab 9 | ✔ | ✔ | ✔ | ✔ | tab |
| Cpt Code (+ CPT drawer) | tab 10 | ✔ | ✔ | ✔ | ✔ | tab |
| Appointment & service state transitions | tab 11 | ✔ | ✔ | ✔ | ✔ | tab (read-only log) |
| Visit Note State Transitions | tab 12 | ✔ | ✔ | ✔ | ✔ | tab (read-only pivot) |
| External Providers (+ drawer) | tab 13 | ✔ | ✔ | ✔ | ✔ | tab |
| System Health | tab 14 | ✔ | ✔ | ✔ | ✔ | tab (status cards) |
| Fax Testing | tab 15 | ✔ | ✔ | ✔ | ✔ | tab (form) |
| Developer Tools | tab, only on local/development builds | ✔ | ✔ | ✔ | ✔ | tab |
| Cities | tab (needs `VIEW_CITIES`); also `/dashboard/cities` | ✔ | ✔ | ✖ | ✖ | tab |
| EHI Export | tab (needs `EXPORT_PATIENT_EHI` or `EXPORT_TENANT_EHI`) | ✔ | ✖ | ✖ | ✖ | tab |
| Audit Logs | tab (needs `AUDITTRACES_READ_RECORD`) | ✔ | ✔ | ✔ | ✔ | tab (documented by the audit group; summarised here) |
| Permission Matrix | tab, Super Admin only | ✔ | ✖ | ✖ | ✖ | tab (read-only matrix) |
| User Permissions | tab, Super Admin only | ✔ | ✖ | ✖ | ✖ | tab (editable matrix) |
| Notification Deliveries | tab, Super Admin only; also `/dashboard/notification-deliveries-v2` (no guard) | ✔ | tab ✖ · page opens (*observed*; API answered 502 in our session) | tab ✖ · page *(inferred)* | tab ✖ · page *(inferred)* | tab / page |
| Clinic Holidays | tab, Super Admin only | ✔ | ✖ | ✖ | ✖ | tab (table + month calendar) |
| User Preference Defaults | tab, Super Admin only | ✔ | ✖ | ✖ | ✖ | tab (form) |
| AI Models (+ AI model drawer) | tab, Super Admin only | ✔ | ✖ | ✖ | ✖ | tab |
| AI Model Analysis | tab, Super Admin only | ✔ | ✖ | ✖ | ✖ | tab (analytics dashboard) |
| Custom Added Lab Tests (+ review dialog) | tab, Super Admin only; `/dashboard/settings/custom-lab-tests` etc. redirect here | ✔ | ✖ | ✖ | ✖ | tab |
| Service catalog | `/dashboard/service` (Administration › Service catalog) | ✔ | ✔ (*observed*) | ✔ | ✖ | page (+ service modal, Mark-as-test confirm) |
| CPT Pricing | `/dashboard/cpt-insurance-pricing` (More › CPT Pricing) | ✔ | ✖ (*observed*: redirected to `/dashboard/visits`) | ✖ | ✖ | page (price grid) |
| Visit-note state stats | `/dashboard/stats` (no guard permission) | ✔ | ✔ | ✔ | ✔ | page |

*(Role columns for tabs are computed from each role's JWT permissions + the tab rules in code, and were checked
in the browser for SA, RC and MA — see §Settings shell.)*

## Access model — how roles and permissions gate the UI

Moved to [access.md §3](../access.md#3-how-permissions-gate-the-app).

## Roles page

- **Route / entry:** `/dashboard/roles` (standalone page, `RoleTableComponent`). No menu item points to it in
  the current navigation (the old Settings "Roles" tab is dead code: the shell still contains a `role-table`
  panel for an activeTab "Roles" that is never put in the tab list, and `/dashboard/settings/roles` — the default
  child route — renders the Settings shell's first tab instead). Reached by URL only.
- **Roles:** route needs `VIEW_SETTINGS`, which **all four test roles hold**. *Observed* for RC: the page opens, lists
  all 19 roles **and shows "+ Add Role"** (`GET /role` is allowed for non-admins); the Add/Edit drawer opens too —
  saving would need backend role-management rights (no `ROLE_*` key exists in the permission catalogue; *(inferred)*
  the API restricts writes to Super Admin, as it does for `GET /permission`). SA: full.
- **Purpose:** list, create and edit roles (name, description, type, permissions).
- **Layout:** top-right primary button **"+ Add Role"**; below it a white card: title "Role Table", a magnifier
  icon that expands a search field, the record count ("19 records") on the right; table; footer "Showing 1–10 of
  19 records", "Per page" select (5/10/25/50) and ‹ › buttons.
- **Data shown** *(observed, 19 rows)*:

| Column | Source | Notes |
|---|---|---|
| Name | `name` | free text; system roles are SCREAMING_SNAKE (`SUPER_ADMIN`), user-made ones are anything ("Test123", "12") |
| Description | `description` | may be empty |
| Role Type | `roleType` | `MEDICAL` / `NON_MEDICAL`, shown raw |

  Search: server-side `searchString` (300 ms debounce). Sort: click a header → column menu → `sort`/`order` params.
  Default order = newest first *(observed)*. Page size default 10 (the "Per page" select wrongly shows **5** while
  10 rows are listed — *observed* bug, same on every table built with this table component).
- **Row click / right-click** opens a floating context menu with one item **Edit** (icon `edit`). There is no
  delete and no actions column.
- **API:** `GET /role?page=1&per_page=10[&searchString][&sort&order][&filters]` → `{records:[{id,name,description,roleType}], meta:{total,count,per_page,page,pages}}`.
- **UX notes:** no permission count, no member count, no "system role" lock (SUPER_ADMIN and PATIENT are editable
  like any test role), no delete/duplicate, junk roles ("12", "Test123", "Test1243") pollute production data —
  the new product needs role templates, a protected flag and a usage count.
- **Kit mapping:** `pageHeader` (actions: Add role) · `dataTable` · **NEW: rowMenu** (see Reusable elements).

### Complete list of roles

Moved to [access.md §2](../access.md#2-roles) (19 roles with type, description, grant count and landing page).

### Add Role / Edit Role (`app-role-form` + `app-role-form-interface`)

- **Entry:** "+ Add Role" → title **"Create Role"**; row › Edit → title **"Edit Role"**, fields pre-filled from the
  row (the permissions are mapped from `row.permissions[].permissionId`, but the list endpoint returns no
  `permissions`, so **Edit opens with an empty Permissions box** — *observed* on `TESTER` (106 grants): the box
  is blank and "Update" would send `permissions: []`, wiping the role. A dangerous defect; the new product must
  load the role's grants before editing).
- **Layout:** a centred modal styled as a "drawer" (30 vw × 95 vh, rounded, backdrop click = close): header with
  title + close (×); body form where every field shows its label twice (a bold label above **and** an outlined
  floating label inside, e.g. "Name *" / "Name*"); footer two full-width buttons **Cancel** (stroked) and
  **Create / Update** (primary, spinner while saving).

| Label | Control | Required | Validation / message | Options | Default |
|---|---|---|---|---|---|
| Name * | text (`cc-input`) | yes | `required` → "Name is required." (*observed* on blur) | — | "" |
| Description | text | no | — | — | "" |
| Role Type * | searchable single select (`enum-select`, typeahead input with clear ×) | yes | `required` → "Select Role Type is required!" (from code) | `MEDICAL`, `NON_MEDICAL` (raw enum labels, *observed*) | none |
| Permissions For Role | searchable multi-select (`api-select-v2`, chips) | no | — | `GET /permissions/module?page=1&per_page=30[&search]` (paged, loads more on scroll; *observed*), label = permission **code** only (no description, no group), value = permission id | [] |

- **Actions:** Create → `POST /role/module {name, description|null, roleType, permissions:[permissionId], creatorId}`;
  Update → `PATCH /role/module/:id` (same payload). Invalid form → error toast "Please fill all required
  fields." and all fields marked touched. Success: "Role created successfully" / "Role updated successfully",
  form reset, drawer closed, table reloaded. Error → HTTP error dialog, **form is reset anyway** (user loses input).
- **UX notes:** picking among 218 raw codes (`SERVICEINSTANCE_ACTION_SHARE_PATIENT_MEETING_LINK`…) without
  descriptions or grouping is the core pain this group must fix — the Permission Matrix already shows the better
  model (grouped, described, with dependencies) but is read-only for roles.
- **Kit mapping:** `dialog` (side sheet) · `field` ×3 · `combobox` (multi) → replaced by **NEW: permissionMatrix**.

## Permissions page

- **Route:** `/dashboard/permissions` (`PermissionTableComponent`, `VIEW_SETTINGS` → all four roles can open it).
  `/dashboard/settings/permissions` does **not** show it (lands on the Settings shell).
- **Roles:** SA ✔. *Observed* for RC: the page opens but `GET /permission` is refused — an **error dialog** (red "!"
  icon, title "Error", text **"Super admin only"**, button Close) and the empty table "No permission records found"
  / "Showing 0 of 0 records" (). The route guard and the API disagree.
- **Purpose:** read-only catalogue of the 218 backend permissions.
- **Layout:** card "Permission Table" (search icon, count "218 records"), table, paginator. No buttons, no row
  menu (row click emits only).

| Column | Source | Format |
|---|---|---|
| Name | `name` | permission code, e.g. `EXPORT_TENANT_EHI` |
| Description | `description` | sentence; quality varies from precise ("Settings: show the Results tab and read results. Also lets the visit note load its objective results…") to boilerplate ("Permission to update city records") |
| Permission Group | `permissionGroup` | one of 13 groups (below), raw enum |

- **API:** `GET /permission?page&per_page[&searchString][&sort&order]` → `{records:[{id,name,description,permissionGroup}], meta}`.
- **Permission groups and sizes:** SETTINGS 63 · INVENTORY 43 · CONSULTATION 28 · APPOINTMENT 25 · PATIENT 22 ·
  DASHBOARD 11 · CLINIC 10 · RPM_AI 6 · EMPLOYEE 4 · AVAILABILITY 3 · USER 1 · HUB 1 · STAFF 1. (The backend
  grouping is coarse and partly wrong — e.g. `CPT_PRICING_ACTION_OPEN_PAGE` and `INCOMINGFAX_*` sit under
  DASHBOARD; the matrix UI re-groups by screen instead.)
- **Junk row:** a permission named "12" (description "21", group CLINIC) exists and is granted to no role.
- **Kit mapping:** `dataTable` (read-only), `filters` (group).

## Settings › Permission Matrix (`app-permission-matrix`, mode "roles")

- **Entry:** Settings › "Permission Matrix" (Super Admin only). Badge **"Super Admin only"** beside the title.
- **Purpose:** read-only overview of what each role can see and do, grouped by screen, with dependency hints.
  Subtitle: "What each role can see and do in the app, read-only. Super Admin holds every permission implicitly
  and is not listed. To give one person more than their role allows, use User Permissions."
- **Layout** *(observed)*: header (title, badge, subtitle) → toolbar: **"Roles shown"** multi-select with chips
  (default: Healthcare Provider, Receptionist, Supervising Provider; if none of these exist, the first 3 roles),
  **"✓✓ All roles"** link-button (disabled when all are shown), search field "Search permissions across all
  modules" with clear (×) → two-pane body:
  - **left "MODULES" sidebar**: "All · One" links (All = every module + expand all; One = only the first module);
    one row per module with a checkbox icon, label and permission count; when a multi-group module is active its
    sub-groups appear as indented links with counts. Clicking a module toggles it (at least one stays active);
    during a search each module shows its hit count instead.
  - **right table**: bar "N permissions · M roles", legend chips **Granted** (filled blue box), **Not granted**
    (empty box), **No effect** (dashed amber box — "Granted, but a permission it needs is missing — hover the box
    to see which"), button **Expand all / Collapse all**. Header row: "Permission" + one column per role showing
    the abbreviation (e.g. "HCP"), the full label (truncated) and the per-column count "granted/shown" (e.g.
    "1/1"). Body: a collapsible group row per (module › sub-group) with a chevron, label and count, plus a
    tri-state group checkbox per column (disabled in roles mode); then one row per permission: **UI label**
    (plain-language description), ⓘ icon whose tooltip is the backend description, a **"Restriction"** badge for
    capability-removing permissions ("Ticking this box takes capability away"), a grey line **"Needs …"** and/or
    **"Included in …"**, the code in monospace (e.g. `VIEW_DASHBOARD`), then a checkbox per role column. Rows
    whose prerequisite is in the same sub-group are indented (`depth 1`).
- **Cell states:** granted / not granted / **no effect** (granted but a prerequisite missing; tooltip "No effect:
  also needs <labels>"); in users mode also **via role** (locked, tooltip "Via role: <role labels>") and
  **changed/unsaved** (highlight). In roles mode **every checkbox is disabled** (class `pm-readonly`).
- **Search:** matches code, UI label or backend description (case-insensitive); hits expand their groups;
  empty → row "🔍 No permissions match “<query>”."
- **Loading / error:** spinner; on failure toast "Could not load the permission matrix".
- **API:** `GET /role/permission-matrix` → `{roles:[{id,name,roleType}], permissions:[{id,name,description,permissionGroup}] (218), grants:{roleId:[permissionId]}}`.
  Only permissions present both in that list and in the UI catalogue are shown (89 today). Super Admin is
  filtered out of the columns.
- **Save path exists in code but is unreachable in roles mode**: `PATCH /role/module/:roleId {name, permissions}`
  per dirty role, toast "Saved N role(s) — changes apply at next sign-in".
- **Rules — the UI catalogue** *(from code)*: modules and sub-groups (89 permissions): Dashboard (1) · Reports (5) ·
  Patient Reports (2) · Appointments (4) · Availability (3) · Patients › Patient list (6) / Registration &
  activation (2) / Health record (PHR) (4) · Encounters (3) · Services › Services page (2) / Service menu
  (Services page and encounters) (11) · Visit Notes › Pages (5) / Actions (5) · Administration › Pages (9) ·
  More (6) · Settings (16) · Inbound Fax (1) · Inventory (2) · Whole app (2). Deliberately **excluded** from the
  matrix (legacy or unused): `RPM_AI_VIEW_DASHBOARD`, `CLINIC_ACCESS_ALL_CLINICS`, `MERGE_PATIENTS`,
  `VIEW_CONSULTANTS`, `VIEW_SOAP_NOTE`, `SOAPNOTE_EDIT_PROVIDER_FIELDS`,
  `SERVICEINSTANCE_ACTION_VIEW_SOAP_NOTE_IN_PROGRESS`. Dependencies ("Needs"): each `REPORT_GENERATE_*` needs
  Open Reports; Book/Edit appointments and appointment notes need Show Appointments; Edit availability needs Show
  Availability; Every provider's availability needs Edit availability; patient-list actions need Show Patients;
  activation link needs Resend registration; PHR master-list write needs PHR access; Specimen manage needs Specimen
  read; Work on encounters needs Show Encounters; every service-menu action needs Show Services **or** Show
  Encounters; Convert to cash/insurance need Edit a service; Addendums page needs Approval **or** Completed page;
  read-all-addendums needs Addendums page; read-all-completed needs Completed page; Approve other providers' notes
  needs Approve own; Addendum on others' notes needs Addendum on own; Service catalog needs Show Services; Edit
  official letters needs Official Letter; Edit CPT prices needs CPT Pricing page; all 14 Settings tabs and Audit
  Logs need Open Settings. "Included in": own-orders patient-report review is included in all-orders review;
  Order Note view is included in Order Note edit. Restriction: `AUDIT_READ_ONLY_ACCESS`.
- **UX notes:** the best-designed screen of the group (clear grouping, plain-language labels, dependency
  warnings). Gaps: roles cannot be edited here (users must go back to the raw drawer); only 89 of 218
  permissions are covered (inventory, RPM-AI, CRUD keys like `CPTCODE_UPDATE_RECORD` are invisible); role
  columns are labelled from enum names; no export/print; no diff between two roles.
- **Kit mapping:** **NEW: permissionMatrix** (the whole screen), `combobox` (roles shown), `searchBar`,
  `status` (legend), `accordion` (groups).

### The role × permission matrix as the UI groups it

Moved to [access.md §5](../access.md#5-role--permission-matrix--grouped-by-screen-89-permissions).

## Settings › User Permissions (`app-permission-matrix`, mode "users")

- **Entry:** Settings › "User Permissions" (Super Admin only), same component as the matrix.
- **Purpose:** grant extra permissions to individual staff members on top of their roles. Subtitle: "Grant extra
  permissions to individual staff members on top of what their roles give. Permissions that come from a role are
  shown locked — change those in the Permission Matrix. Changes apply at the user's next sign-in."
- **Layout:** like the matrix, plus top-right **"N unsaved"** amber pill, **Discard** (stroked) and **Save
  changes** (primary, spinner) — both disabled while nothing is dirty. The column picker becomes a staff search
  "Search staff by name, email or employee no." (`GET /users/grantable-staff`, paged; options show full name +
  e-mail; **Super Admin users are listed but disabled** with the hint "Super Admin — holds every permission").
  Columns = chosen staff: initials (first + last word initial), full name, sub-line = their role abbreviations
  joined by " · " or "No role". Empty state row: "👤 Pick one or more staff members above to see and edit their
  permissions." Legend adds **Via role** and **Unsaved**.
- **Cell rules:** a permission inherited from any of the user's roles is checked **and disabled** (tooltip "Via
  role: Receptionist, …"); otherwise the box toggles the user's *direct* grant; the group checkbox grants/revokes
  every non-inherited permission in the group (tooltip "Grant all <group> → <user>" / "Revoke all …"); each toggle
  updates the dirty counter (toggling back reduces it).
- **API:** `GET /role/permission-matrix` + `GET /users/direct-permissions` → `{userId:[permissionId]}`; save =
  for each dirty user `PUT /users/:userId/direct-permissions {permissionIds:[…]}` in parallel; toast "Saved N
  user(s) — changes apply at next sign-in"; failure toast "Saving failed — nothing was reverted, reload to see the
  current state". Discard restores the loaded state.
- **UX notes:** good model (effective = role ∪ direct, inherited shown locked). Missing: revoke-from-role
  (deny) entries, expiry dates for temporary grants, an audit trail view, "who has permission X" reverse lookup.

## Backend permission catalogue × roles

Moved to [access.md §6](../access.md#6-full-permission-catalogue--roles-218-permissions): all 218 permissions with descriptions, groups and grants for all 19 roles.

## Settings shell (`/dashboard/settings`, `app-settings`)

- **Route / entry:** profile (avatar) menu › Settings → `/dashboard/settings`; the URL immediately becomes
  `/dashboard/settings/roles` (default child route) while the shell shows its **first tab**. Any
  `/dashboard/settings/{roles,services,departments,permissions}` URL shows the same shell (children have no outlet).
  Deep link only for Custom Added Lab Tests (`?tab=custom-lab-tests`, see §Access model).
- **Roles:** `VIEW_SETTINGS` (all four test roles). Tab lists *(observed SA, RC and MA; HP computed from JWT + code)*:
  - **SA (27):** System Lab Tests, Common Lab Tests, Diagnosis Keywords, Lab Tests Catalog, System Imaging Tests,
    System Procedures, System Vaccinations, Results, Result Option Sets, Cpt Code, Appointment & service state
    transitions, Visit Note State Transitions, External Providers, System Health, Fax Testing, Developer Tools,
    Cities, EHI Export, Audit Logs, Permission Matrix, User Permissions, Notification Deliveries, Clinic Holidays,
    User Preference Defaults, AI Models, AI Model Analysis, Custom Added Lab Tests.
  - **RC (18):** the 15 base tabs + Developer Tools + Cities + Audit Logs.
  - **MA, HP (17):** the 15 base tabs + Developer Tools + Audit Logs.
  - A user with `VIEW_SETTINGS` but no tab key sees an empty page (the permission description warns: "without one
    the page is empty").
- **Purpose:** one place for every configuration/admin tool.
- **Layout** *(observed)*: horizontal divider under the app bar; left **nav column** (flex 1, sticky, own scroll)
  listing tabs as rows with the **same "group" (people) icon for every item** and the label; active row = light
  action-blue background + bold; vertical divider; right **content panel** (flex 4, white, own scroll, 20 px
  padding) rendering the active tool. No search, no grouping, no tab descriptions, no URL sync.
- **States:** the active tab is component state only (refresh → first tab); switching tabs destroys the previous
  tool (unsaved drawer input is lost).
- **Dead code:** the shell still contains panels for "Roles", "Services", "Permission", "Departments", "Emails",
  "States", "Visit Notes", "Service", "Service Cpt Code", "Service Instance", "Visit", "Invoice", "Payment Record",
  "Invoice Item" that no tab list ever activates (the components `services-table`, `service-cpt-code-table`,
  `invoice-table`, `soap-note-settings`, `email-settings`… are therefore unreachable here).
- **UX notes:** 27 flat items with identical icons; no grouping by domain (clinical code sets vs. integrations vs.
  access vs. AI vs. logs); labels inconsistent ("Cpt Code" vs "CPT Codes" in permission text, "Lab Tests Catalog"
  vs permission "Global Lab Tests"). The new product should group the nav (see Reusable elements › settingsShell)
  and make each tool deep-linkable.
- **Kit mapping:** **NEW: settingsShell** (grouped nav + panel), `tabs` (vertical variant) as fallback.

### Shared table behaviour in the Settings tools *(from code, observed)*

Most tools use one generic table: card header (title, magnifier that expands a search box with 300 ms debounce and
clear ×, "N records" on the right), column headers that open a sort/filter menu (filter chips appear above the
table with "×" to clear), body rows, footer "Showing a–b of N records", "Per page" select and ‹ › buttons.
**Clicking a row (or right-clicking) opens a floating context menu at the pointer** with the row actions (often a
single "Edit"); there is no visible action affordance, which is the most important discoverability defect of the
admin area. Tables with `actionsColumn` show a "more_horiz" button per row instead (Notification Deliveries,
Clinic Holidays). Drawers opened from these tables (add/edit forms) are custom overlays: dimmed backdrop (click =
close without confirmation), header title + ×, body, footer **Cancel** + **Create/Update**; invalid save →
"Please fill all required fields." and every field marked; HTTP errors open an error dialog.

## System Lab Tests · System Imaging Tests · System Procedures · System Vaccinations (`orderable-table`)

- **Route / entry:** Settings tabs (one component with a fixed `orderableType` filter: `LAB`, `IMAGING`,
  `PROCEDURE`, `VACCINATION`).
- **Roles:** tab keys `SETTINGS_TAB_SYSTEM_LAB_TESTS` / `_SYSTEM_IMAGING_TESTS` / `_SYSTEM_PROCEDURES` /
  `_SYSTEM_VACCINATIONS` (SA, RC, MA, HP). Create/edit need `ORDERABLE_CREATE_RECORD` / `ORDERABLE_UPDATE_RECORD`
  (SA, RC, MA have both; HP only CREATE) — not checked in the UI.
- **Purpose:** the clinic's catalogue of orderable items ("orderables") that clinicians pick in the visit note /
  order screens, each with its result definitions.
- **Layout:** right-aligned primary button **"+ Add System Lab Test"** (resp. "Add System Imaging Test", "Add
  System Procedure", "Add System Vaccination"); table card titled "Available System Lab Tests" (resp. "…Imaging
  Tests", "…Procedures", "…Vaccinations").
- **Data shown** *(observed counts: 158 lab, 37 imaging, 32 procedures, 32 vaccinations)*:

| Column | Source / format |
|---|---|
| Name | `name` |
| Abbr | `abbr` (often upper-snake, may be empty) |
| Code | `procedureCode` ‖ `labTestCode` ‖ "-" (LOINC for labs, SNOMED for procedures, "-" for imaging/vaccines) |
| Type | `orderableType` raw (`LAB`…) — redundant inside a type-filtered tab |
| Specimen Types | **LAB tab only**: specimen type displays joined with ", " or "Any" |
| Supported At Our Lab | "Yes" if the orderable is linked to ≥1 sellable service (`Service.length>0`), else "No" |
| Created At | date-time `MM/DD/YYYY, h:mm AM` |

  Empty: "No lab test records found" / "No imaging test records found" / "No procedure records found" / "No
  vaccination records found". Row menu: **Edit** only (no delete, no deactivate).
- **API:** `GET /orderable?page&per_page&filters={"orderableType":"LAB"}[&searchString&sort&order]`.
- **Kit mapping:** **NEW: codeSetTable** (see Reusable elements), `dialog` (side sheet) for the form.

### Orderable drawer — "Create/Edit System Lab Test" (`app-orderable-form` › `app-orderable-form-interface` › `app-orderable-resultables-panel`)

- **Entry:** Add button (type pre-set and locked) or row › Edit.
- **Layout** *(observed)*: a large centred modal (styled as a drawer, header title + ×, footer Cancel / Create|Update);
  two columns: left = Name picker, code, specimen types, Abbr, Orderable Type, ✨ Generate Results; right = the
  **results panel** (attach-existing multi-select + inline results grid).

| Label | Control | Required | Validation / message | Options / behaviour |
|---|---|---|---|---|
| Name * (Imaging, Vaccination) | text | yes | "Name is required." | — |
| Name * (Lab) | **picker button** "Click to select system lab test" (search icon; green ✓ when linked to the global catalogue, plus a grey line "<catalogue name> (<LOINC>)") | yes | on save without a catalogue pick: **"Please select a System Lab Test from search."** | opens **Select System Lab Test** dialog (below); typing in Name is not possible |
| Name * (Procedure) | picker button "Click to select system procedure" | yes | — | opens **Select System Procedure** dialog |
| Abbr | text | no | — | can be filled by AI "Generate Results" |
| Orderable Type * | select | yes | "Select orderable type is required!" | Lab · Imaging · Procedure · Vaccination; **disabled** when opened from a typed tab |
| ✨ Generate Results | gradient AI button (spinner while running) | — | — | hidden for Vaccination; `POST /orderable/generate-resultables` with the draft → fills the results list and the abbreviation |
| Results | multi-select (`/resultable`, search) + **inline results grid** | no | — | hidden for Vaccination (switching to Vaccination clears results) |
| SNOMED Procedure Code | read-only text "Auto-filled from search" | — | — | Procedure only |
| Lab Test Code | read-only text | — | — | Lab only (LOINC) |
| Specimen types | multi-select (`/clinical-terminology/specimen-types`, label + code) | no | — | Lab only; hint "Specimens for this test can only be of these types. Leave empty to allow any." |

- **Inline results grid** (generic array form, title "Results", "+" button = Add Result, empty "No result added";
  *observed* in the drawer only Name · Abbr · Type are visible without horizontal scrolling, each row has a drag
  handle and a red ×):
  columns Name · Abbr · Type (read-only: Quantity/Text/Coded value) · Result Unit · **LOINC** (candidate picker:
  suggested codes, "No code", "More: search all codes" → search dialog "LOINC code") · **UCUM** (candidate picker
  "UCUM unit", also sets Result Unit) · Normal Low · Normal High · Warn Low · Warn High (numeric columns disabled
  for non-quantity results) · Answers (option set name, read-only) · Reference Range (text, disabled for numeric).
  Missing LOINC/UCUM cells are flagged red. Rows can be multi-selected and deleted ("Are you sure you want to
  delete N selected item(s)?"), re-ordered (`PATCH /orderable/order {orderableId, resultableIds}`), added/edited in
  the **Result drawer** (see Results tab). Deleting a result from an orderable =
  `DELETE /resultable?orderableId=…&resultableId=…`.
- **Select System Lab Test dialog** (960 px): title "Select System Lab Test", search "Search by test name or LOINC
  code" (min 2 chars, `GET /lab-order/labtest-search?query=`), "Current Selection" box (Name, Code), result columns
  Name · LabCorp Name · Code · Description, empty "No lab tests found" with the hint "Can't find the lab test you
  are looking for? You can still add a custom lab test." + button → **Add Custom Lab Test dialog**. Picking fills
  Name, Lab Test Code (LOINC) and the global-catalogue link.
- **Select System Procedure dialog:** "Search by procedure name or SNOMED code" (`GET /procedure-order/search?query=`),
  columns Name · SNOMED Code, empty "No procedures found".
- **Observed:** "Create System Vaccination" shows only Name, Abbr and Orderable Type (no results, no AI button);
  "Create System Procedure" shows the procedure picker + "SNOMED Procedure Code"; opening **Edit** fires one
  `GET /orderable/:id` plus **one `GET /resultable?searchString=<id>` per attached result** (12 calls for a CBC —
  an N+1 pattern).
- **Actions:** Cancel / backdrop → close (no dirty check). Create → `POST /orderable`, Update → `PATCH /orderable/:id`
  with `{ccsId, name, abbr, orderableType, labTestCode, globalLabTestCatalogId, specimenTypes:[{typeCode}] (LAB
  only), procedureCode, globalProcedureCatalogId, resultables:[{resultableId, name, abbr, resultValueType,
  optionSetId, loincCode, resultUnit, resultUnitCode, referenceRangeText, normalLow, normalHigh, warnLow,
  warnHigh}]}` (results with blank names dropped). Toasts "Orderable created successfully" / "Orderable updated
  successfully".
- **Rules:** type change → Vaccination clears results; non-Lab clears lab code + catalogue link; non-Procedure
  clears procedure code. Opening from a "custom lab test" flow can auto-open the lab search with a prefilled query.
- **UX notes:** labs can only be created from the global catalogue (good for data quality) but the picker is a
  button that looks like a text box; results editing happens in a dense 13-column inline grid inside a drawer.
- **Kit mapping:** `dialog` (side sheet) · `field` · `combobox` · **NEW: codePicker** (search dialog with
  suggestions) · **NEW: inlineGridEditor** (editable rows with reorder/bulk delete) · AI action button.

### Add Custom Lab Test dialog (`app-add-custom-lab-test-dialog`)

- **Entry:** the empty-result action of the Select System Lab Test dialog (also from order screens in the
  visit-note group). Pre-fills Name with the search text.
- **Layout:** header "Add Custom Lab Test" + ×; blue notice "This is saved as a Pending Review entry. It's usable
  on this order right away, and your organization's superadmins are emailed immediately so it can be confirmed.";
  fields; results panel (same inline results grid + ✨ Generate Results); footer Cancel + "Add Custom Lab Test".

| Label | Control | Required | Validation / behaviour |
|---|---|---|---|
| Name * | text | yes | on save, `GET /lab-order/catalog/check-name?name=` — if a test with that name exists a banner offers "Use this entry" / keep mine |
| Lab Test Code (LOINC) * | text, placeholder "e.g. 58410-2" | yes | debounced (350 ms) `GET /lab-order/catalog/check-loinc?code=`; "Checking this code..."; if it exists: banner "A lab test with this LOINC code already exists: <name> with LOINC <code>, not the code you entered. Do you want to use that test instead?" → **Yes, use this entry** / **No, mine is different**; if the match is itself pending: "A superadmin is reviewing it now, so it won't be added to the catalog a second time. You can still put it on this order — it will link to that same pending entry." → **Add it to this order**; hint "We'll verify this against LOINC during review." |
| Abbr | text | no | may be filled by Generate Results |
| Results | inline results grid | no | Generate failure: "Could not generate results. Add rows manually if needed." |

- **Actions:** save is disabled while checking or while a duplicate banner is open; `POST /lab-order/catalog/custom
  {name, labTestCode, abbr?, resultables?}` → closes returning the new catalogue entry; error "Could not add this lab
  test. Please check the details and try again."
- **Rules:** creates a `PENDING_REVIEW` global-catalogue entry (status machine below) and e-mails super admins.
- **Kit mapping:** `dialog`, `field`, **NEW: duplicateGuardBanner** (inline "did you mean" resolution).

## Common Lab Tests (`common-lab-orders`)

- **Route / entry:** Settings › Common Lab Tests. Key `SETTINGS_TAB_COMMON_LAB_TESTS`; writes need
  `COMMONLABORDER_CREATE/UPDATE/DELETE_RECORD` (SA, RC, MA).
- **Purpose:** design the clinic's **quick-pick lab requisition**: named groups (e.g. "ORGAN OR DISEASE PANELS",
  "ALPHABETICAL/COMBINATION TESTS") each holding ordered lab tests from the global catalogue; clinicians see this
  layout when ordering labs.
- **Layout** *(observed)*: header card "Common Lab Tests" with **"+ New Group"**; below, a paper-like
  **requisition canvas** paginated like a PDF ("‹ Page 1 of 2 ›"): each page has 4 columns × 20 rows; a group
  header row (dark navy bar, upper-case name, drag handle, icons **Add lab order** ⊕, **Rename group** ✎,
  **Delete group** 🗑) followed by test rows (drag handle, LabCorp code or "-----", test name with a smaller
  LabCorp name under it, LOINC code right-aligned, hover-only × **Delete Item**). Tooltip on a test name:
  "LabCorp Name: … / LOINC Code: … / Lab Test: … / LabCorp Code: …".
- **Interactions:** drag a group header to reorder groups (saves `orderNo` for every group in parallel); drag a
  test within its own group to reorder (cannot move a test into another group); hovering the page arrows while
  dragging flips pages.
- **Dialogs:**
  - **New Lab Group / Edit Lab Group** (`app-common-lab-order-group-edit-dialog`, 650 px): one input "Group Name"
    (placeholder "e.g., ORGAN OR DISEASE PANELS"); **Save Group** disabled while blank; toast "Lab group template
    saved"; blank save → "Group name is required".
  - **Add Lab Order** search dialog (980 px): "Search by name or LOINC" (min 2), columns LOINC · Name · LabCorp
    Name · LabCorp Code, empty "No matches found."; the pick is resolved to a catalogue entry
    (`POST /common-lab-orders/resolve-catalog {name, labTestCode, labCorpDisplayName}`) then appended; toast "Item
    successfully added".
  - Delete group → confirm "Common Lab Group: <name>" → toast "Common lab order group deleted"; delete item →
    confirm "Common Lab Order: <test>" → "Item successfully deleted".
- **States:** loading "Loading common lab tests..."; empty "No groups created yet" / "Create groups to build your
  common lab tests." + **Create First Group**.
- **API:** `GET /common-lab-orders` → groups `[{commonLabOrderGroupId, name, orderNo, items:[{globalLabTestCatalogId,
  globalLabTestCatalog:{name, labTestCode, labCorpCode, labCorpDisplayName}}]}]`; `POST /common-lab-orders {name}`;
  `PATCH /common-lab-orders/:id {name, globalLabTestCatalogIds[] | orderNo}`; `DELETE /common-lab-orders/:id`;
  `GET /common-lab-orders/catalogs?search&limit=500`.
- **UX notes:** WYSIWYG requisition is a strong idea; but no undo, every drag is an immediate save, deletes use a
  generic confirm, and the canvas is not usable on small screens.
- **Kit mapping:** **NEW: requisitionCanvas** (paged multi-column grouped list with drag-and-drop), `dialog`,
  **NEW: codePicker**.
- **Related dialog (visit-note side):** `app-common-lab-order-template-dialog` (chunk of the visit note) lets a
  clinician pick tests from these groups while ordering — documented by the visit-note group; it reads the same
  `GET /common-lab-orders`.

## Diagnosis Keywords (`app-diagnosis-search-keyword`)

- **Route / entry:** Settings › Diagnosis Keywords. Key `SETTINGS_TAB_DIAGNOSIS_KEYWORDS`; writes need
  `DIAGNOSISSEARCHKEYWORD_CREATE/UPDATE/DELETE_RECORD` (SA, RC, MA).
- **Purpose:** curated synonyms for the visit-note diagnosis search: a keyword (e.g. "ANEMIA", "AFIB") maps to an
  ordered list of ICD-10 diagnoses that are offered first when a clinician types it.
- **Layout** *(observed)*: header "Diagnosis Search Keyword"; search box "Search by diagnosis keyword" with
  **"Search in"** filter chips **Keyword** (default on) · **ICD-10 Code** · **Diagnosis Names** (at least one
  stays on); **"+ New Diagnosis Keyword"**; a table with columns ICD-10 Code · Diagnosis Names · Actions where each
  keyword is a **group header row** (upper-case keyword + icons Add diagnosis ⊕, Rename diagnosis keyword ✎, Delete
  diagnosis keyword 🗑) followed by its mappings (code, long name with tooltip, × Delete diagnosis). Mappings are
  drag-reorderable (vertical). Client-side paginator "Diagnosis keywords per page:" 10/25/50/100 with label "Page 1
  of 16" (*observed* ~16 pages).
- **Search rules:** case-insensitive contains; results ranked keyword match first, then ICD-10 code, then name;
  when matching by code/name only the matching mappings are shown. Empty result: "No matches" / "No <fields>
  matches "<term>"."
- **Dialogs:** **New/Edit Diagnosis Keyword** (650 px): input "Diagnosis Keyword" (placeholder "e.g., diabetes"),
  **Save Keyword** disabled while blank, toast "Diagnosis keyword saved", blank → "Diagnosis keyword is required";
  after save the list reloads, jumps to the keyword's page and flashes it (1.8 s highlight). **Add Diagnosis**
  search (980 px): "Search by name or ICD-10 code" (min 2), columns ICD-10 · Name; duplicate → "This ICD-10 code is
  already in this diagnosis keyword group."; toast "Diagnosis successfully added". Deletes: confirm "Diagnosis
  Keyword: <kw>" / "Diagnosis Search Keyword: <diagnosis>" → "Diagnosis keyword deleted" / "Diagnosis successfully
  deleted".
- **States:** "Loading diagnosis keywords..."; empty "No diagnosis keywords created yet" / "Create diagnosis
  keywords to curate diagnosis search results." + **Create First Diagnosis Keyword**; keyword with no mappings →
  row "No diagnoses yet".
- **API:** `GET /diagnosis-search-keyword` (all, client-side paging) → `[{id, keyword, mappings:[{icd10SerialNo,
  icd10Code:{icd10Code1, longName}}]}]`; `POST {keyword}`; `PATCH /:id {keyword, icd10SerialNos[]}` (order = array
  order); `DELETE /:id`; diagnosis search via the diagnosis service.
- **Related dialogs (visit-note side, same entity family):** `app-add-diagnosis-type-dialog` and
  `app-diagnosis-group-edit-dialog` (favourite diagnosis groups in the visit note) — see §Other dialogs.
- **Kit mapping:** **NEW: groupedListEditor** (group rows + ordered children + per-group actions), `filters`
  (chips), `pagination`, `dialog`, **NEW: codePicker**.

## Lab Tests Catalog (`global-lab-test-catalog-table`)

- **Route / entry:** Settings › Lab Tests Catalog. Key `SETTINGS_TAB_GLOBAL_LAB_TESTS` (description: "show the
  Global Lab Tests tab and read the global lab test catalog"); edit needs `GLOBALLABTESTCATALOG_UPDATE_RECORD`.
- **Purpose:** the master lab test catalogue (LOINC-based, *observed* 351 entries) and its mapping to the
  reference lab's (LabCorp) order codes/names.
- **Layout:** card "Lab Test Catalog" (search, "351 records"), columns **Lab Test** (name) · **LOINC Code** ·
  **LabCorp Code** ("-" if none) · **LabCorp Name** ("-"); page sizes 10/25/50/100. Row menu: **Edit LabCorp
  Details**. Empty "No lab test catalog records found".
- **Edit LabCorp Details dialog** (`app-edit-lab-corp-code-dialog`, ≤520 px): title + sub-line "<test name>
  (<LOINC>)"; inputs **LabCorp Code** ("Enter LabCorp code") and **LabCorp Name** ("Enter LabCorp display name"),
  both optional (blank = clear); Save → confirmation "Update LabCorp Details" / "Update the LabCorp details for
  "<name>"?" (Update / Cancel) → `PATCH /global-lab-test-catalogs/:id/lab-corp-code {labCorpCode, labCorpDisplayName}`
  → toast "LabCorp details updated successfully".
- **API:** `GET /global-lab-test-catalogs?page&per_page[&searchString&sort&order]`.
- **UX notes:** no filter for "missing LabCorp code" although that is the main maintenance task; free-text
  LabCorp names (observed junk values) show the need for validation against the lab's compendium.
- **Kit mapping:** `dataTable`, `dialog`, `field`, **NEW: codeSetTable** (with a "mapped / unmapped" filter).

## Custom Added Lab Tests (`custom-lab-test-catalog-table`, Super Admin only)

- **Route / entry:** Settings › Custom Added Lab Tests; `/dashboard/settings?tab=custom-lab-tests`; the e-mail sent
  to super admins presumably links here *(inferred)*.
- **Purpose:** review queue for lab tests clinicians added on the fly (Add Custom Lab Test).
- **Layout** *(observed)*: segmented filter **Under Review** (default) · **Approved** · **All**; table "Custom
  Added Lab Tests" (11 under review observed): Lab Test · LOINC Code · Status ("Under Review"/"Approved") · Results
  (number of result rows or "Narrative only") · Submitted (date-time) · Submitted By (staff name) · Approved ·
  Approved By ("-" when pending). Page sizes 10/25/50/100. Empty "No custom lab tests found". Row menu: **Review**
  (pending) / **View** (approved).
- **Review Custom Lab Test dialog** (`app-review-custom-lab-test-dialog`, 760 px): title "Review Custom Lab Test"
  (or "Custom Lab Test" when approved); notice — pending: "Approving adds this lab test to the catalog exactly as
  entered. It cannot be edited here — if the details are wrong, leave it pending and ask the clinician to re-enter
  it." / approved: "This lab test has been approved and is available in the catalog."; summary "LAB TEST <name>";
  definition list LOINC code · Abbr · Submitted · Submitted by · Approved · Approved by; "RESULTS" table Name · Unit ·
  Normal Low · Normal High · Warn Low · Warn High, or "No result rows — this test was saved for narrative-only
  results."; footer **Close** + **Approve** ("Approving..." while saving; hidden once approved). Error: server
  message or "Could not approve this lab test."
- **API:** `GET /custom-lab-test-catalogs?page&per_page&status=PENDING_REVIEW|APPROVED[&searchString]`,
  `GET /custom-lab-test-catalogs/:id`, `PATCH /custom-lab-test-catalogs/:id/approve {}`.
- **State machine:** `PENDING_REVIEW` → (Approve, Super Admin) → `APPROVED`. No reject/edit path (pending
  entries can be used on orders immediately).
- **UX notes:** no reject, no edit, no merge-into-existing; the only remedy for a bad entry is "leave it pending".
- **Kit mapping:** `tabs` (segmented), `dataTable`, `dialog`, `facts`, `status`.

## Results (`resultable-table`)

- **Route / entry:** Settings › Results. Key `SETTINGS_TAB_RESULTS` (also lets the visit note load objective
  results); writes need `RESULTABLE_CREATE/UPDATE_RECORD` (SA, RC, MA).
- **Purpose:** master list of **result definitions** ("resultables": analytes/observations such as "Kiwi IgE Level
  kU/L") that orderables reference and that result entry uses.
- **Layout:** "+ Add Result"; card "Results Table" (*observed* 710 records).

| Column | Format |
|---|---|
| Name | text |
| Abbr | text |
| Result Unit | display unit (e.g. "%", "kU/L") |
| LOINC Code / Display | "<LOINC> — <name>" or "—" |
| Result Type | Quantity · Text · Coded value (column filter) |
| Result Unit (UCUM) | UCUM code or "—" |
| Reference Range | text or "—" |
| Normal Low · Normal High · Warn Low · Warn High | numbers |

  Empty "No lab result records found". Row menu **Edit**. API `GET /resultable?page&per_page[&searchString&sort&order&filters]`.

### Result drawer — "Create Result" / "Edit Result" (`app-resultable-form`)

Two-column grid in three sections:

| Section | Label | Control | Required | Validation / message | Notes |
|---|---|---|---|---|---|
| Basics | Name * | text | yes | required and not blank → "Name is required." | |
| Basics | Abbreviation | text | no | | |
| Basics | LOINC code | search select (`/clinical-terminology/loinc`, "Search LOINC code or test", shows code) | no | | full width |
| Result | Result type | select | yes | | **Quantity** (default) · **Text** · **Coded value**; disabled with hint "Locked: finalized results have already been recorded for it." once results exist |
| Result | Option set * | select (active option sets, up to 100) | when Coded | "An option set is required for a coded value." | hint "No active option sets: add one under Result Option Sets first."; cleared when type changes |
| Result | Unit (UCUM) | search select (`/clinical-terminology/ucum`, "Search units") | no | | Quantity only; picking sets "Shown as" |
| Result | Shown as | text, disabled ("Set by the UCUM unit") | — | | display unit |
| Reference range | Normal: Low – High | 2 numbers | no | "Normal low cannot be above normal high." | Quantity only |
| Reference range | Warning: Low – High | 2 numbers | no | "Warning low cannot be above warning high." · "Warning low cannot be above normal low." · "Warning high cannot be below normal high." | Quantity only |
| Reference range | In words | text ("e.g. Negative, <1:40") | no | | disabled with hint "Unavailable while numeric ranges are set — clear them to use text." |

- **Actions:** invalid → "Please fill all required fields." or the range message; `POST /resultable` /
  `PATCH /resultable/:id {name, abbr, loincCode, resultValueType, optionSetId (coded only), referenceRangeText,
  resultUnit, resultUnitCode, normalLow, normalHigh, warnLow, warnHigh (quantity only)}`; toasts "Result created" /
  "Result updated".
- **Rules:** range ordering warnLow ≤ normalLow ≤ normalHigh ≤ warnHigh (each pair checked only when both set);
  numeric fields are dropped for non-quantity types.
- **Kit mapping:** `dialog` (side sheet), `field`, `combobox`, **NEW: rangeField** (low–high pair with ordering
  validation).

## Result Option Sets (`app-result-option-set-table`)

- **Route / entry:** Settings › Result Option Sets (key `SETTINGS_TAB_RESULTS`).
- **Purpose:** coded answer lists (SNOMED-backed) for "Coded value" results.
- **Data** *(observed, 11 sets)*: columns Name · Description ("—") · Items (count) · Type badge **System** (info
  blue) / **Custom** (outline) · Status badge **Active** (green) / **Inactive** (grey). System sets seen: Accepted /
  Rejected / Unknown (3) · Detected / Not detected / Inconclusive (3, inactive) · Dipstick grade (6) · Normal /
  Abnormal (2) · Positive / Negative / Indeterminate (3) · Present / Absent (2) · Reactive / Non-reactive /
  Indeterminate (3) · Susceptibility (3). Empty "No result option sets found". No column filter. Row menu **Edit**.
- **Option-set drawer** — "Create Result Option Set" / "Edit Result Option Set" (`app-result-option-set-form`):
  - info banner (edit): "System set: it can be edited but not deleted." and/or "Saved options can't change —
    deactivate an option and add a new one instead.";
  - **Name** * (text) + **Active** toggle on one row; **Description (optional)**;
  - "Options (N)" header + **"+ Add option"**; error line "Option codes must be unique within the set.";
  - one row per option: ▲ Move up / ▼ Move down, for new rows a **SNOMED value picker** ("Search SNOMED values",
    `/clinical-terminology/result-option-values`), the display text ("Pick a SNOMED value" until picked), the code,
    an **Active** toggle (tooltip "Inactive options are hidden from result entry") and × "Remove unsaved option";
    saved options are read-only (code/display locked);
  - footer: **Delete** (warn; only for custom sets in edit mode), Cancel, Create/Update.
  - Validation: name required; ≥1 option; every option needs a code; codes unique. Messages: "Option codes must be
    unique within the set." or "Please fill the name, add at least one option, and pick a SNOMED value for every
    new option."
  - API: `GET /result-option-set/:id`, `POST /result-option-set`, `PATCH /result-option-set/:id {name, description,
    isActive, items:[{optionItemId?, code, orderNo, isActive}]}`, `DELETE /result-option-set/:id` (confirm "Result
    option set: <name>"; 409 → "This option set is used by one or more results and cannot be deleted. Mark it
    inactive instead."); toasts "Result option set created/updated successfully", "Result option set deleted".
- **Kit mapping:** `dataTable` + `status` badges, `dialog`, **NEW: orderedOptionListEditor** (rows with reorder,
  active toggle, locked saved rows).

## Cpt Code (`cpt-code-table`)

- **Route / entry:** Settings › Cpt Code. Key `SETTINGS_TAB_CPT_CODES`; writes `CPTCODE_CREATE/UPDATE_RECORD`.
- **Purpose:** the billing procedure codes (CPT/HCPCS) used by services and the CPT pricing grid.
- **Layout / data** *(observed 81 records)*: "+ Add CptCode"; card "CptCode Table" with columns **Code** ·
  **Description**. Empty "No cptcode records found". Row menu **Edit**. No delete, no active flag, no modifiers, no
  effective dates.
- **CPT drawer** — "Create Cpt Code" / "Edit Cpt Code" (`app-cpt-code-form`): **Code *** (text, "Code is
  required.") · **Description *** (text, "Description is required."). No format validation (*observed* junk codes
  like "tyui" exist). Save → `POST /cpt-code` / `PATCH /cpt-code/:id {code, description}`; "CptCode created
  successfully" / "CptCode updated successfully"; on error the form is reset.
- **API:** `GET /cpt-code?page&per_page[&searchString&sort&order]`.
- **UX notes:** needs code-format validation (5 chars, numeric or HCPCS pattern), uniqueness, status, and a view of
  where the code is used (services, pricing).
- **Kit mapping:** **NEW: codeSetTable**, `dialog`, `field`.
- *(Unreachable legacy, from code)* **Service Cpt Code** table/drawer (`service-cpt-code-table`,
  `app-service-cpt-code-form`): links a Service (select `/service`) to a Cpt Code (select `/cpt-code`, label =
  description), columns "Cpd Code" [sic] · Description · Created At, `POST/PATCH /service-cpt-code {serviceId,
  cptCodeId}` — superseded by the CPT field on the service form.

## External Providers (`external-provider-table`)

- **Route / entry:** Settings › External Providers. Key `SETTINGS_TAB_EXTERNAL_PROVIDERS`; writes
  `EXTERNALPROVIDER_CREATE/UPDATE/DELETE_RECORD` (SA, RC, MA).
- **Purpose:** directory of outside clinicians (referral targets / external result sources).
- **Layout / data** *(observed 11 records)*: "+ Add External Provider"; card "External Providers": **Full Name** ·
  **Email** · **Phone** (10 digits, US format) · **Specialty** ("N/A" if none) · **NPI** (10 digits, may be blank)
  · **Created** (date-time). Empty "No external providers found". Row menu **View Details** · **Edit** (no delete in
  the UI despite the DELETE permission).
- **Drawer** — "Create / Edit / View External Provider" (`app-external-provider-form`, centred 70 vw × 90 vh;
  View mode disables every field and shows only a Close button):

| Label | Control | Required | Validation / message |
|---|---|---|---|
| First Name * | text (name field, placeholder "Enter First Name") | yes | *observed* "Enter First Name is required." (the message is built from the placeholder); letters & spaces only → "Please enter only letters and spaces." |
| Last Name * | text ("Enter Last Name") | yes | *observed* "Enter Last Name is required." |
| Email * | e-mail ("Enter Email") | yes | *observed* "Please enter a valid email address." (also shown when empty) |
| Phone Number * | phone control: fixed "+1" prefix + mask `(###) ###-####` | yes | *observed* "Mobile number is required"; invalid → "Please enter a valid phone number." |
| Address | text | no | — |
| State | select (`/public/lookups/states`) | no | — |
| City | select (cities of the chosen state; disabled until a state is picked) | no | — |
| Zip Code | text | no | "Please enter a valid ZIP code (e.g., 12345 or 12345-6789)." |
| Specialty | select (`/specialty`) | no | — |
| NPI Number | text | no | "Please enter a valid 10-digit NPI number." |
| DEA Number | text | no | "Please enter a valid DEA number (2 letters followed by 7 numbers)." |

  Save → `POST /external-provider` / `PATCH /external-provider/:id {firstName, lastName, email, phoneNumber, npi,
  dea, address, zip, specialtyId, cityId, stateId}`; "External Provider created successfully" / "… updated
  successfully". (Validation texts come from the shared input's field types NAME/EMAIL/PHONE/ZIP/NPI/DEA.)
- **API:** `GET /external-provider?page=1[&per_page&searchString…]`.
- **UX notes:** no NPI registry lookup here (the order screens have an NPPES search `/nppes/providers`), no fax
  number (referrals are faxed), no duplicate detection.
- **Kit mapping:** `dataTable`, `dialog`, `field` (name/email/phone/zip/NPI/DEA presets), `combobox`
  (state → city dependent).

## System Health (`system-health`)

- **Route / entry:** Settings › System Health. Key `SETTINGS_TAB_SYSTEM_HEALTH` (SA, RC, MA, HP).
- **Purpose:** live status of every dependency.
- **Layout** *(observed)*: header (shield icon) "System Health Check" / "Monitor the status of all system services and
  APIs" + **⟳ Check All**; a grid of cards, each with name, its own ⟳ ("Check this service"), "N seconds ago",
  and a status line with icon: ✔ **Healthy** (green) / ⚠ **Unhealthy** (red, tooltip = error text) / unknown;
  spinner "Checking..." while running. Checks run automatically when the tab opens.

| Card | Check |
|---|---|
| Network | `GET https://httpbin.org/status/200` (third-party) |
| Backend | `GET /health-check` |
| Transcription Server | `GET <transcription>/health-check` + `POST <transcription>/health-check/aws` → two lines "Server: …" and "AWS: …" |
| Transcription Server (New) | same on the new transcription server |
| Medication DB | `GET /medication-db/health-check` |
| Gemini · Open AI · Perplexity · Anthropic · Grok · Deepseek · Vertex AI | `GET /ai-health/{gemini,openai,perplexity,anthropic,grok,deepseek,vertex}` |
| Report Server | `GET /reports/report-server-health` |
| EzClaim API | `GET /ezclaim/health` |
| ScriptSure | `GET /scriptSure/health` |
| Microphone | browser microphone permission + a 10-bar live audio-level meter ("Test microphone"); *observed* "Permission Not Set" |

  *Observed* (SA): Healthy — Network, Backend, both transcription servers, Medication DB, Gemini, Open AI,
  Perplexity, Anthropic, Report Server, EzClaim; Unhealthy — Grok, Deepseek, Vertex AI, ScriptSure; "AWS:
  Unhealthy" on both transcription cards is an artefact of the look-only guard (that check is a POST).
- **UX notes:** good at-a-glance page; missing: history/uptime, last-incident, who to call, grouping (core / AI /
  integrations), and it should not depend on a public third-party endpoint for "Network".
- **Kit mapping:** **NEW: healthCheckGrid** (cards with status, last-checked relative time, per-card re-check),
  `status`, `meter` (mic level).

## Fax Testing (`app-fax-testing`)

- **Route / entry:** Settings › Fax Testing. Key `SETTINGS_TAB_FAX_TESTING`. *Not opened in the browser — the
  look-only guard swallows clicks on anything containing "fax"; documented from code.*
- **Purpose:** developer/QA tool that injects a PDF as if it were an incoming fax for the selected clinic.
- **Layout:** card "Incoming Fax Testing"; label "Select PDF File" + native file input (`accept=application/pdf`);
  button **Send Fax** ("Uploading..." while sending; disabled until a file is chosen and a clinic is selected);
  below, "Response:" (pretty JSON, grey) or "Error:" (pretty JSON, red).
- **API:** `POST /apis/v1/inbound-documents/fax` multipart `{file, clinicId}`.
- **UX notes:** a raw test harness living in production settings and visible to receptionists, nurses and
  providers; the new product should move it to a developer area.
- **Kit mapping:** `field` (file), `button`, code block.

## Developer Tools (`app-developer-tools`, local/development builds only)

- **Layout** *(observed)*: construction icon, "Developer tools", note "Only shown on local and development builds.";
  row "Diagnosis verification cache" — "Remembered name matches are replayed instantly instead of re-running the
  pipeline. They survive prompt, stage and threshold changes, so clear them after tuning. Currently holding N
  entries." + stroked warn button **Clear cache** (spinner while clearing).
- **API:** `GET /diagnosis-verification/cache` → `{entries}`; clear = `DELETE /diagnosis-verification/cache…` *(from
  code; not clicked — the guard does not catch "Clear cache", so it was deliberately avoided)* → dialog "Diagnosis cache cleared" / "<n> cached diagnosis match(es) removed. The next verification
  will resolve every name from scratch." or "Error" / "Could not clear the diagnosis verification cache."
- **Roles:** visible to every role that can open Settings (no permission check) on dev builds.

## EHI Export (`app-ehi-export-settings`)

- **Route / entry:** Settings › EHI Export (needs `EXPORT_PATIENT_EHI` or `EXPORT_TENANT_EHI`; among the roles only
  SUPERVISING_PROVIDER holds `EXPORT_PATIENT_EHI` and **nobody** holds `EXPORT_TENANT_EHI`, so the "Export all
  patients" button is effectively Super-Admin-only; of the test accounts only SA sees the tab).
- **Purpose:** ONC §170.315(b)(10) Electronic Health Information export — machine-readable archives of patient
  records; this tab lists export jobs and starts a whole-tenant export. (Single/selected-patient exports are
  started elsewhere — patient list/PHR, other groups.)
- **Layout** *(observed)*: title "Electronic Health Information Export", sub-line "Complete, machine-readable patient
  record archives (ONC §170.315(b)(10)).", links (stroked buttons, open in a new tab) **Format documentation** and
  **Data dictionary**, warn button **🗄 Export all patients** (only with `EXPORT_TENANT_EHI`); table "Export jobs".

| Column | Format |
|---|---|
| Scope | Single patient · Selected patients · All patients |
| Patients | count, or "All" for tenant exports |
| Status | Pending · Processing · Cancelling (`CANCELLATION_REQUESTED`) · Completed · Failed · Cancelled · Expired; failures append " — <message>" (e.g. "Failed — The export could not be completed. Contact an administrator.") |
| Requested by | staff full name |
| Requested | date-time |
| Archive expires | date-time (≈7 days after completion) or "—" |

  Page size 10 (options 5/10/25/100), empty "No EHI exports have been requested.". Row menu: **Download**
  (completed jobs) or **Cancel export** (queued/running jobs).
- **Actions / API:** `GET /ehi-export/jobs?page&per_page`; **polling**: while any job is Pending/Processing/Cancelling
  the list re-polls every 3 s, backing off ×2 on errors up to 60 s; **Export all** → dialog "Reason for EHI export"
  ("Export every non-test patient in this tenant as one archive. Other administrators will be notified."; required
  textarea "Reason for export", placeholder "Describe why this export is needed — do not include patient names or
  identifiers", error "A reason is required."; buttons Start export / Cancel) → `POST /ehi-export/all {reason}` →
  toast "Tenant EHI export queued." (single/selected exports elsewhere use `POST /ehi-export/patient/:id` — 409
  returns the already-running job — and `POST /ehi-export/patients {patientIds, reason}`); Cancel → confirm "Cancel EHI export" / "Request cancellation of this EHI export?" (buttons
  "Cancel export" / "Keep export") → toast "Cancellation requested."; Download → file download of the archive.
- **Kit mapping:** `dataTable`, `status`, `dialog` (confirm), **NEW: jobQueueTable** (auto-polling job list with
  progress/expiry and per-row download/cancel).

## AI Models (`ai-model-table`, Super Admin only)

- **Purpose:** registry of LLM models the backend may call (alias → provider + vendor model + capabilities).
- **Data** *(observed 62 records)*: "+ Add AI Model"; columns **Alias** · **Provider** (filterable: OPENAI, ANTHROPIC,
  GEMINI, VERTEX, DEEPSEEK, PERPLEXITY, GROQ, GROK) · **Vendor Model** (effective model name) · **Capabilities**
  (upper-case list, e.g. "TEXT GENERATION, STRUCTURED OUTPUT, VISION, STREAMING, REASONING") · **Context Window**
  ("—" if unset) · **Obsolete** ("Obsolete" or "—"). Row menu **Edit**. Empty "No AI models found".
- **AI model drawer** — "Create / Edit AI Model" (`app-ai-model-form`):

| Label | Control | Required | Validation / message | Help text |
|---|---|---|---|---|
| Alias * | text ("e.g. gemini-2.5-flash") | yes | required → *observed* "e.g. gemini-2.5-flash is required." (placeholder-built message); pattern `^[A-Za-z0-9._-]+$`; max 128 | "The name you use in `.env` and in code. Letters, digits, dot, dash and underscore only." |
| Provider * | select | yes | required | options OPENAI, ANTHROPIC, GEMINI, VERTEX, DEEPSEEK, PERPLEXITY, GROQ, GROK; "Each provider has an executor in the backend. Adding a new provider requires code." |
| Vendor Model Name | text ("Leave empty if same as alias") | no | max 128 | "Only needed when the vendor uses a different name, e.g. alias claude-4.5-sonnet → claude-sonnet-4-5-20250929. Will send: <effective name>" (live preview) |
| Capabilities | multi-select ("Select capabilities") | no | — | text generation, structured output, vision, audio transcription, embedding, tool calling, streaming, reasoning, web search |
| Context Window | number ("e.g. 1048576") | no | — | |
| Max Output Tokens | number ("e.g. 4096") | no | — | |
| Obsolete | checkbox | no | — | "Tick once the vendor supersedes this model. The row stays callable so nothing in flight breaks and past calls can still be priced — it is marked so it is not chosen for new work." |
| Wire Options (JSON) | code textarea (placeholder `{ "thinkingMode": false, "thinkingBudget": 0 }`) | no | must parse: "Config must be valid JSON" / "Config must be a JSON object, e.g. { "temperature": 1 }" | "Per-model options the executor reads: thinkingBudget, reasoningEffort, temperature, api. Leave empty for defaults." |

  Save → `POST /ai-models` / `PATCH /ai-models/:id {alias, provider, providerModelName (null if same as alias),
  capabilities[], contextWindow, maxOutputTokens, obsolete, config (object|null)}`; toasts "AI model created
  successfully" / "AI model updated successfully". No delete (obsolete flag instead).
- **API:** `GET /ai-models?page&per_page[&searchString&filters]`, `GET /ai-models/:id`.
- **Kit mapping:** `dataTable`, `dialog`, `field` (incl. JSON editor), `choice`/`multiple` (capabilities).

## AI Model Analysis (`ai-model-analysis`, Super Admin only)

- **Purpose:** usage/cost/failure analytics of all LLM calls.
- **Layout** *(observed)*: filter card — **From** / **To** date pickers, **Models** (multi, each option shows its
  provider), **Operations** (multi), **Outcome** (All · Successful · Failed), **Group by** (Day · Week · Month);
  preset buttons **7 days · 30 days · 90 days · 1 year** (granularity auto: >120 d → month, >45 d → week), **Reset**
  (warn) and **Refresh**. Default = last 30 days by day.
- **KPI cards** (each with ⓘ hint): Total Calls ("Provider invocations, including retries and fallbacks") ·
  Successful · Failed · Failure Rate (warn tone) · Input Tokens ("Summed across calls whose vendor reported usage")
  · Output Tokens · Total Tokens ("Input plus output") · Reporting Calls ("Calls that reported token usage. Others
  are not counted as zero.", shown as "a / b"). *Observed 30-day values:* ~13.1 k calls, 15.2 % failure, ~109 M
  tokens.
- **Charts:** Calls Over Time (success vs failed), Token Usage by Model (input/output stacked bars), Calls by
  Operation (top operations, e.g. `soap-note-preconsult`, `diagnosis-consensus`, `medication-safety`…), Provider
  Share (donut by provider), Failure Rate by Model. Empty: "No calls in this range" / "No token usage reported in
  this range".
- **Tables:** By Model (Model · Calls · Failed · Tokens · Share with a mini bar), By Operation (same), Recent Calls
  (When · Model · Operation · In · Out · Status badge ok/error with the error as tooltip).
- **API:** `GET /ai-models/analytics/filters`, `GET /ai-models/analytics/summary?granularity&from&to[&models&endpoints&outcome]`,
  `GET /ai-models/analytics/recent-calls?…`.
- **Kit mapping:** `filters`, `chart` (area, bars, donut), KPI tiles (`meter`/stat), `dataTable`.

## Notification Deliveries (`notification-delivery-v2-table`, Super Admin tab; also `/dashboard/notification-deliveries-v2`)

- **Roles:** tab = Super Admin only; the standalone route has **no permission check** (any staff member can open it
  by URL; the API decides).
- **Purpose:** delivery log of the notification engine (e-mail, SMS, in-app inbox, push) with retry chains.
- **Data** *(observed 40,068 records, page size 25, actions column)*: Event (e.g. "Book Appointment Verification Otp
  Generated", "Patient Registration Link Resent") · Reference (filter) · Occurred · Policy (e.g.
  `otp.book-appointment.sms`) · Template version ("v1") · Audience rule · Plan Status · Channel (filter: INBOX, EMAIL,
  SMS) · Delivery Status (filter: PENDING, SENT, FAILED (red), SKIPPED, CANCELLED, SUPERSEDED) · Push ("a/b accepted",
  "0 devices" or "-") · Reason · Reason detail · Recipient type (filter: PATIENT, PROVIDER, SUPERVISING_PROVIDER,
  RECEPTIONIST, BILLING_ADMIN, ADMIN, STAFF, SUPERVISOR, USER, OTP_RECIPIENT, UNKNOWN) · Recipient (address; "-"
  for inbox) · Attempt · Created · Actions (⋯). Row click does not open the menu (actions button only).
- **Row action "View retry chain"** → right side panel "Notification V2 / Delivery retry chain": event, policy,
  template version, audience; an ordered list of attempts ("Attempt N", status, channel, recipient, reason, reason
  detail, changed) with **Device deliveries** (outcome "Accepted by FCM" / "Token invalid — device deactivated" /
  "Temporary error — retrying", FCM error, message id, first/last attempted) or "No device outcome recorded";
  "Loading retry chain…". For FAILED deliveries the row menu adds (after a divider) **Resend** and the panel shows
  **Resend failed delivery** ("Resending…"); both ask a browser `confirm("Resend this failed delivery?")` →
  `POST /notification-v2/deliveries/:id/resend` → the old row becomes `SUPERSEDED`, toast "Delivery queued for
  resend." and the chain reloads with the new attempt.
- **API:** `GET /notification-v2/deliveries?page&per_page=25&sort=createdAt&order=desc[&searchString&status&channel&referenceType]`,
  `GET /notification-v2/deliveries/:id/chain`.
- **UX notes:** 17 columns of raw keys; recipient addresses are shown in clear (privacy); no date-range filter.
- **Kit mapping:** `dataTable`, `filters`, `status`, `dialog` (side sheet), **NEW: attemptTimeline**.

## Other Settings tabs (owned by neighbouring groups — summary only)

- **Clinic Holidays** (SA only): header "Clinic Holidays" / "Manage clinic closures and partial-day unavailable
  times."; **+ Add Holiday**; Clinic filter (All Clinics / one); table Holiday Name · Clinic · Date ("Fri, Aug 14,
  2026") · Type (Full Day / Partial Day) · Time ("8:00 AM - 6:00 PM" or "-") · Repeat Yearly (Yes/No) · Actions (⋯
  Edit / Delete → "Delete Holiday" / "Are you sure you want to delete "<name>"? This cannot be undone."); a
  **Calendar View** month grid (‹ October 2026 ›) marking holidays. Drawer fields: Clinic *, Holiday Name * ("e.g.
  Independence Day"), Date * ("Date is required."), Holiday Type * (Full Day / Partial Day), Start Time * / End Time
  * for partial days ("Start time is required", "End time is required", "Value isn't a valid time", "Value is too
  early/late" — bounded by clinic hours, default 08:00–23:00), Repeat Yearly ("Recurs on the same month and day every
  year."), Notes; rule "The clinic day has already started — use Partial Day for the remaining hours."; overlap
  check against existing holidays. API `/clinic-holidays` (paginated list, range list `?dateFrom&dateTo`, CRUD).
- **User Preference Defaults** (SA only): "Product-wide defaults. Header and button colors apply to every user.
  Other settings do not overwrite a user's saved choice — they only affect users who still use Default." Sections:
  **Display** (Navbar style: Horizontal (top bar) / Vertical (icon rail); Header color and Button color: Dark ·
  Subtle navy · Classic navy · Brighter navy · Custom (colour input); Form / Preview ratio: 50/50 · 60/40 · No
  preview; Consult interview layout: draggable split percentages for Questions / Differential / Physical exam /
  Problem list) and **Clinical Settings** (HPI format on sick visit notes: Single field / Multiple fields; Orders &
  results view: Table / Timeline / Document; SOAP Forms View: Edit all / View all; Include screening on new Sick
  Visit Notes: Yes / No); **Save settings**. API `GET /user-ui-preference/system-defaults`, `PATCH` same.
- **Cities** (needs `VIEW_CITIES`: SA, RC): "Cities" / "Manage cities used across the app."; search "Search cities";
  **+ Add city**; one column Name; footer "Showing 1–10 of 31,868 cities". Writes `CITIES_CREATE/UPDATE_RECORD`.
- **Audit Logs** (needs `AUDITTRACES_READ_RECORD`: all four roles): "Detail Level" select (Verbose…), ⟳ Refresh, tabs
  **Trace Logs** · **Query Engine** · **Action Logs**; trace table Action · Module · Status · Actor · User · Duration
  · IP Address · Date & Time (266,874 records observed). Documented in depth by the audit group.

## Other dialogs and widgets in this group's selector list (used outside Settings — summary *(from code)*)

| Selector | Where it appears | What it does / fields | API |
|---|---|---|---|
| `app-multi-llm-config-dialog` | visit note, before running the multi-LLM assessment | title "Multi-LLM Configuration", text "Customize Multi-LLM generation options. Turn off configurations for a faster layout, or enable them for more comprehensive analysis."; one switch **Comprehensive Analysis** — "Include detailed clinical reasoning and supporting findings (positive/negative) for each diagnosis." (default on); Cancel / **Confirm and Run** → `{isReasoning, includeFindingsForDiagnosis}` | none (caller runs the AI) |
| `app-partner-ehr-sync-panel` | Staff drawer, Clinic drawer, patient registration form | compact status chip "partner EHR · Synced / Not linked / Unavailable / Checking…" with tone dot; ⓘ menu: status label ("Linked to partner EHR" / "Not linked to partner EHR" / "partner EHR status unavailable" / "Checking partner EHR sync status"), "Registry ID <code>", server message, hint "Initial partner EHR link requires RPM registration from the PHR toolbar." (unlinked patients), **Refresh status**; ⟳ **Sync with partner EHR** button shown when not linked (disabled for unlinked patients) → toast "<message>" / "Synced with partner EHR successfully." / "partner EHR sync failed." | `GET /partner-ehr/sync-status/:entityType/:id`, `POST /partner-ehr/sync/:entityType/:id` |
| `app-orderable-value-form(-interface)` | lab result entry (orders/results group) | results grid ANALYTE · RESULT · REFERENCE RANGE · FLAG (Valid/Invalid), "Value (<unit>)" inputs, link to a test or existing patient order ("Search tests", "Search patient orders", Match Mode, **Add as External Result**), Dates (Collection date & time, Report date & time), Comments ("Add a note for whoever reviews this next..."); save rule "Add a report file, report date/time, or at least one result value before saving." | `/orderable-value` |
| `app-common-lab-order-template-dialog` | visit note › lab orders | "Common Lab Orders" — "Click items to immediately add or remove them from the plan."; search "Search by name, LabCorp code, or LOINC..."; "Search other lab orders"; "Loading requisition templates...", "No matching lab orders found."; **Done** — renders the Common Lab Tests layout as a pick list | `GET /common-lab-orders` |
| `app-add-diagnosis-type-dialog` | visit note › assessment | chooser with three options **Differential Diagnosis** · **Problem List** · **Z-Code** (chevron rows) | — |
| `app-diagnosis-group-edit-dialog` | visit note › differential diagnosis groups | fields **Name** ("e.g. Chronic diarrhea with weight loss and joint pain"; hint "Name the presenting problem this group answers - not a diagnosis.") and **Details** (optional; "Onset, course, key associated symptoms"; "The details are what the assistant is told about it; the name is yours and stays as written."); list "In this group:" with ICD-10 Code · Name · Billable; Cancel / Save | `PATCH /assessment/:id` |
| `app-screening-form(-interface)` | visit note / PHR screenings | questionnaire table Question · Answer · Score; autosave states "Saving…" / "Saved"; draft actions Keep all · Clear all · Undo · Discard draft; "This screening has no scored questionnaire."; "Loading screening form…" | `/screening` |
| `app-document-form-interface` | patient documents | Document name, Document category, Date on document, Interpreter (optional), Document details, Document file; Cancel / save | `/document` |
| `app-services-form(-interface)` (legacy) | unreachable Settings "Services" panel | Service Name *, Service Cost * (number), Department * (select `/deparment`); `POST/PATCH /services {serviceName, serviceCost, departmentId}`; table "Services Table" (Service Name, Service Cost) | `/services` |
| `app-screening-link-dialog`, `app-user-settings` | other groups | user settings = personal preferences dialog opened by `/dashboard/user-settings` (closing it navigates back) | — |

## Service catalog (`/dashboard/service`, `ServiceTableComponent` › `service-table`)

- **Route / entry:** `/dashboard/service`; menu **Administration › Service catalog** (label from the permission
  catalogue; the menu itself is documented by the shell group). Guard `VIEW_SERVICE_CATALOG` ("Open the Service
  catalog page (Administration)"; dependency: needs Show Services).
- **Roles:** SA ✔ (bypass) · RC ✔ (*observed*, 207 services, same layout) · MA ✔ (holds the key) · HP ✖ (no key →
  redirected to its landing route). Writes need `SERVICE_CREATE_RECORD` / `SERVICE_UPDATE_RECORD` (held by no test
  role except via SA bypass — RC/MA can open the drawer but the save would be rejected *(inferred)*). "Mark as Test /
  Normal Service" needs `VIEW_TEST_SERVICE` (SA only).
- **Purpose:** the sellable services of the clinic (consultations, lab/imaging/procedure/vaccination services,
  other) with price, duration, linked orderable and billing CPT code. Services are what front desk adds to an
  encounter; their price and CPT drive billing.
- **Layout** *(observed)*: newer **worklist shell** — dark navy header band with title **"Service catalog"**,
  subtitle "Manage services offered by the clinic." and, on the right, "<Clinic> · <weekday, Mon D>"; below, a wide
  search field "Search services" (300 ms debounce) and the primary button **"+ Add service"**; then the table card.
  The list reloads when the global clinic changes (services are clinic-scoped).
- **Data shown** *(observed: "Showing 1–10 of 207 services")*:

| Column | Source / format |
|---|---|
| Name | `name` |
| Price | `price` (plain number, no currency symbol; blank if null) |
| Service Type | `serviceType` raw: CONSULTATION · LAB · IMAGING · PROCEDURE · VACCINATION · OTHER |
| Description | `description` |
| Consultation Type | `consultSubType` raw: SICK_VISIT · WELL_VISIT (blank for non-consultations) |
| Service Status | "Test" / "Normal" (`isTestService`; column only with `VIEW_TEST_SERVICE`, filterable) |

  Row click → context menu **Edit** and (with `VIEW_TEST_SERVICE`) **Mark as Test Service** (icon `science`) or
  **Mark as Normal Service** (icon `miscellaneous_services`). Empty "No service records found". Footer label uses
  "services".
- **Mark as Test / Normal confirmation:** title "Mark as Test Service" / "Mark as Normal Service", message "Are you
  sure you want to mark "<name>" as a test service?" (resp. "normal service"), buttons **Mark as Test** (warn) /
  **Mark as Normal** (primary) + Cancel → `PATCH /service/:id {isTestService: true|false}` → "Service marked as test
  successfully" / "…normal successfully" (errors "Failed to mark service as test/normal"). Test services are hidden
  from users without `VIEW_TEST_SERVICE` elsewhere in the app.

### Create / Edit Service (`app-service-form` › `app-service-form-interface`)

Centred modal, two columns *(observed)*:

| Label | Control | Required | Validation / message | Options / behaviour |
|---|---|---|---|---|
| Name * | text | yes | "Name is required." (*observed*) | |
| Price | number | no | — | default **0**; sent as `Number(price) \|\| null` (0 becomes null) |
| Service Type * | select (`enum-select`) | yes | "Select Service Type is required!" | Consultation · Lab · Imaging · Procedure · Vaccination · Other; **locked in edit mode** |
| Consultation Type * | select | when Consultation | save → "Please select a Consultation Type for CONSULTATION service type." | Sick Visit (`SICK_VISIT`) · Well Visit (`WELL_VISIT`); only shown for Consultation |
| Lab Test * / Imaging Test * / Procedure * / Vaccination * | search select (`GET /orderable?filters={"orderableType":["LAB"]}` …), placeholder "Select Lab Test" etc. | yes for orderable types | Lab without a test on create → "Please select a Lab Test for LAB service type." | only for Lab/Imaging/Procedure/Vaccination; **locked in edit mode**; this link makes the orderable "Supported At Our Lab = Yes" |
| CPT Codes * | search select (`/cpt-code`, label = code), **single** value despite the plural label | marked required for non-consultation types (*observed* red until filled) | "Select CPT Codes is required!" | hidden asterisk for consultations |
| Duration | number with suffix "mins" | required (asterisk) for consultations | — | default **30**; reset to 30 whenever the type becomes Consultation |
| Description | text | no | — | |

- **Actions:** invalid → "Please fill all required fields."; Create → `POST /service`, Update → `PATCH /service/:id`
  with `{name, price, serviceType, orderableId (orderable types only, else null), cptCodeId, description, duration,
  consultSubType}`; toasts "Service created successfully" / "Service updated successfully"; on error the form is
  **reset** (input lost).
- **Rules:** one CPT code per service (billing with several codes/modifiers is not modelled here); service type and
  linked orderable are immutable after creation; price has no currency, no effective dating, no per-payer price
  (that lives in CPT pricing).
- **UX notes:** raw enum values in the table; no filter by type; no archive/deactivate; "test service" toggle hidden
  in a context menu; duplicate names allowed (e.g. several near-identical consultation services observed).
- **Kit mapping:** `pageHeader` (banner variant) · `searchBar` (simple) · `dataTable` · **NEW: rowMenu** · `dialog`
  · `field` (money, number with unit suffix) · `combobox` · `choice` (service type as cards in the redesign).

## Departments (`/dashboard/departments`; also the dead Settings "Departments" child)

- **Roles:** `VIEW_DEPARTMENTS` ("Open the Departments page"): SA (bypass), RC, MA; HP ✖. Writes
  `DEPARMENT_CREATE/UPDATE_RECORD` [sic].
- **Layout / data:** "+ Add department"; table "Deparment Table" [sic] with one column **Department Name**; row menu
  **Edit**; empty "No deparment records found".
- **Drawer:** Department Name * (required) → `POST /deparment` / `PATCH /deparment/:id {departmentName}` → "Deparment
  created successfully" / "Deparment updated successfully" [sic]. Departments are referenced by the legacy
  "Services" entity (service cost per department).
- **Kit mapping:** `dataTable`, `dialog`, `field` — a one-field code set → **codeSetTable**.

## CPT Pricing (`/dashboard/cpt-insurance-pricing`, `app-cpt-insurance-pricing`)

- **Route / entry:** menu **More › CPT Pricing**; guard `CPT_PRICING_ACTION_OPEN_PAGE` ("Open the CPT Pricing page
  (insurance price list)") — held only by CLINIC_ADMIN and BILLING_ADMIN (+ SA bypass); RC/MA/HP are redirected.
  Editing needs `EDIT_CPT_INSURANCE_PRICING` (granted to SUPER_ADMIN, BILLING_ADMIN, CLINIC_ADMIN); without it the
  grid is read-only and a ghost badge **🔒 Read-only** appears in the toolbar.
- **Purpose:** the insurance **fee schedule**: price of every CPT code per insurance payer.
- **Layout** *(observed)*: worklist shell header "CPT Pricing" / "Insurance fee schedule matrix for CPT codes." +
  clinic/date; an **Excel-like grid**: sticky first column "CPT Code" (blue codes), one column per insurance payer
  (*observed* 19 payer columns: national commercial plans, regional Blue Cross plans, Medicare/Medicaid by state, and
  a test payer "Empty Payer"; long names truncated with tooltip), one row per CPT code that has prices (81 rows);
  cells show currency "$1,234.00" or "—" when no price. Footer hint bar: **Enter** Save & move down · **Tab** Save &
  move right · **Esc** Cancel edit · **Del** Clear cell · "💾 Auto-saves on blur".
- **Editing behaviour** *(from code — not exercised: SA can edit and edits auto-save)*: click a cell → inline input
  (placeholder "0.00") focused with caret at the click position; typing accepts "$", "," and spaces; **blur, Enter,
  Tab or an arrow key saves immediately**: empty / "—" / "-" / 0 → `DELETE /cpt-code-insurance-price/cpt-code/:cptCodeId/insurance/:insuranceCompanyId`
  (404 ignored), otherwise `POST /cpt-code-insurance-price {cptCodeId, insuranceCompanyId, price}` (upsert); a small
  spinner shows in the saving cell; invalid number → snackbar "Invalid price value"; failures → "Error saving price" /
  "Error deleting price"; Enter moves down, Tab right (Shift+Tab left, wraps rows), arrows move; Del clears the cell;
  the selected row and column headers are highlighted. Without permission a cell click → snackbar "You do not have
  permission to edit pricing" (arrows still navigate). Load failure → "Error loading pricing data".
- **Add CPT row** *(from code; unreachable)*: an add-row bar ("Type CPT code (e.g., 99213) or search...", top-5
  suggestions "code - description", ✓ / ×; messages "Please select a valid CPT code", "This CPT code is already in the
  table", "You do not have permission to add CPT codes") exists, and the empty state says "No CPT codes. Press Ctrl+N
  or click + to add one." — but **no button or shortcut opens it** (`Ctrl+N` handler is empty), so new CPT codes only
  appear once priced via some other path. Bulk upsert (`POST /cpt-code-insurance-price/bulk`) exists but is unused.
- **API:** `GET /cpt-code-insurance-price/matrix` → `{insuranceCompanies:[{id, payName}], cptCodes:[{cptCodeId, code,
  description}], matrix:[{cptCodeId, code, description, prices:{<insuranceCompanyId>: number|null}}]}`;
  `GET /cpt-code?page=1&per_page=1000` (for the add-row search).
- **Rules:** price ≥ 0, number; 0 means "no price" (deletes the row); no upper bound (*observed* absurd values such as
  $1,000,000,000,…); no effective dates, no history, no self-pay column, no per-clinic schedules.
- **UX notes:** fast keyboard entry but **silent auto-save on blur** makes accidental edits permanent (no undo, no
  audit view, no confirm); no column freeze beyond the code, no search/filter of codes or payers, description of the
  CPT code not shown in the grid (only the code), no CSV import/export.
- **Kit mapping:** **NEW: spreadsheetGrid** (keyboard-navigable editable matrix with per-cell save state and
  undo) · `pageHeader` (banner) · `status` (read-only badge).

## Appointment & service state transitions (`appointment-service-instance-state-transition-table`)

- **Route / entry:** Settings › "Appointment & service state transitions". Key
  `SETTINGS_TAB_APPOINTMENT_STATE_TRANSITIONS` ("show the … tab and read the transition history") — SA, RC, MA, HP.
  `SERVICEINSTANCESTATETRANSITION_CREATE/UPDATE/DELETE_RECORD` exist (SA, RC, MA) but the UI exposes no write.
- **Purpose:** **read-only audit log** of every state change of a service instance (encounter line) and of
  appointments. It is *not* a rule editor: the allowed transitions are configured server-side and delivered per user
  at sign-in (`serviceInstanceTransitions`).
- **Layout** *(observed)*: heading "Appointment & service state transitions" + raised **⟳ Refresh** button; table
  card with the same title, search, "19,202 records" *(observed)*, page sizes 5/10/25/50/100, no actions column and
  **no row menu** (the menu builder returns nothing; the view/edit/delete handlers in code are dead stubs — delete
  even uses a browser `confirm()`).

| Column | Source / format | Filter/sort |
|---|---|---|
| Service / appointment name | service name ‖ appointment's service ‖ appointment reason ‖ "-" | sort |
| Patient Name | patient full name | sort |
| MRT No | patient hospital number (format `AAA-0000000`) | — |
| Service Instance # | zero-padded service number (e.g. `04783`) or "-" | — |
| Service From / Service To | service-instance state or "-" | select filter (states below), sort |
| Appt from / Appt to | appointment state or "-" | sort |
| Reason | free text or "-" | — |
| Transition Time | date-time | date-range filter (converted to the clinic's day start/end), sort; default newest first |

- **API:** `GET /appointment-service-instance-state-transition?page&per_page[&searchString&sort&order&filters={fromState,toState}&start_date&end_date]`
  → records `{transitionId, fromState, toState, appointmentFromState, appointmentToState, reason, transitionTimestamp,
  serviceInstance{serviceNumber, service{name}, visit{patient{hospitalNo, user{fullName}}}}, appointment{…}}`.
  **No actor/user field is recorded** — the log cannot answer "who changed it".

### Service-instance and appointment state machines

States — service instance: `NEW`, `CONFIRMED`, `DECLINED`, `IN_PROGRESS`, `COMPLETE`, `CANCEL`, `CLOSED`, `ERROR`
(badge colours in code: new blue, confirmed green, declined red, in-progress amber, complete emerald, closed grey,
cancel/error red). Appointment: `NEW`, `NO_SHOW`, `CANCELED`.

**Allowed manual transitions per role** (the `serviceInstanceTransitions` map each test user receives at sign-in;
the service menu shows "Mark as …" only when the current state's menu lists the action **and** the map allows the
target):

| From \ To | NEW | CONFIRMED | DECLINED | IN_PROGRESS | COMPLETE | CLOSED | CANCEL | ERROR |
|---|---|---|---|---|---|---|---|---|
| NEW | — | SA RC MA HP | SA RC HP | | | | SA RC HP | SA RC |
| CONFIRMED | SA RC | — | | SA RC MA HP | | SA MA | SA RC HP | SA RC |
| IN_PROGRESS | | | | — | SA RC MA HP | SA RC | SA RC MA HP | SA RC |
| COMPLETE | | | | | — | SA RC | | |
| DECLINED | SA RC | | — | | | | | |
| CANCEL / CLOSED / ERROR | terminal (no manual exit) | | | | | | | |

(Menu availability per state, from code: NEW → Mark Confirmed/Error/Cancel/Decline, Convert to Cash/Insurance;
CONFIRMED → Mark New/In Progress/Error/Cancel/Closed, Pre-Consult, Consult; IN_PROGRESS → Mark Complete/Error/Cancel/
Closed; COMPLETE → Mark Closed, Open Visit Summary; DECLINED → Mark New, Convert to Cash; CANCEL/ERROR/CLOSED → view
only.)

**Observed transitions** (500 most recent log rows, counts): `∅→NEW` 128 · `NEW→CONFIRMED` 106 ·
`CONFIRMED→IN_PROGRESS` 91 · `IN_PROGRESS→COMPLETE` 42 · `CONFIRMED→COMPLETE` 18 · `COMPLETE→CLOSED` 15 ·
`NEW→CANCEL` 11 · `COMPLETE→IN_PROGRESS` 9 · `COMPLETE→CONFIRMED` 4 · `IN_PROGRESS→CANCEL` 3 · `CONFIRMED→CANCEL` 2;
appointments `∅→NEW` 138 · `NEW→CANCELED` 23. The system itself performs transitions that no role may do manually
(`CONFIRMED→COMPLETE`, `COMPLETE→IN_PROGRESS/CONFIRMED` — e.g. visit-note completion and re-opening for an
addendum *(inferred)*). 20 distinct free-text reasons in the sample.

- **UX notes:** the tab mixes two entities in one row; no actor; free-text reasons; no link to the encounter; the
  allowed-transition rules are invisible to administrators (a rules editor is needed — see Reusable elements ›
  transitionTableEditor).
- **Kit mapping:** `dataTable` + `filters` (date range, state) + `status`; **NEW: transitionTableEditor** for the
  missing rules view.

## Visit Note State Transitions (`soap-note-state-transition-table`; also page `/dashboard/stats`)

- **Route / entry:** Settings › "Visit Note State Transitions" (key `SETTINGS_TAB_VISIT_NOTE_STATE_TRANSITIONS`, all
  four roles) and the standalone page **`/dashboard/stats`** (`SoapNoteStateTransitionComponent`, **no permission
  guard**, not in any menu): gradient header card "Visit Note State Transitions" / "Track and analyze state
  transitions for Visit notes. Each state is recorded only once when first reached." with a timeline icon, then the
  same table. (*Observed* on `/dashboard/stats`: "0 RECORDS" / "No state transition records found" while the tab
  showed 4,493 — the page apparently failed to load its data in our session.)
- **Purpose:** per-visit-note timeline — a **pivot**: one row per visit note, one column per state holding the
  *first* time the note reached it.
- **Layout:** section header (history icon) "State Transition History" + "N RECORDS" pill; table card "Visit Note
  State Transitions" (4,493 records *observed*), page sizes 5…100. Columns: Visit Note # · Patient Name · Service #
  · Start · Pre-Consult (Interview) · Pre-Consult (Editable) · Pre-Consult (Complete) · Visit Note (Interview) ·
  Visit Note (Multi-LLM Assessment) · Visit Note (Editable) · Visit Note (Generation) · Visit Note (Plan Finalized)
  · Completed · Cancelled · Closed; cells = date-time or "-". Row menu **View Details** → opens the visit note
  (`/dashboard/visit-note/:soapNoteId`).
- **API:** `GET /soap-note-state-transition?page&per_page[…]` → raw records `{soapNoteId, state, transitionTimestamp,
  soapNote{soapNoteNumber, patient, appointment{serviceInstance{serviceNumber}}}}` pivoted **in the browser** (so the
  "records" count and paging are per transition, not per note — a page of 10 raw rows yields fewer pivot rows).
  No actor recorded.

### Visit-note state machine (states, labels and observed transitions)

| State (code) | Label | Group |
|---|---|---|
| `SOAPNOTE_START` | Start | entry |
| `SOAPNOTE_PRECONSULT_INTERVIEW` | Pre-Consult (Interview) | pre-consult (typically MA) |
| `SOAPNOTE_PRECONSULT_EDIT` | Pre-Consult (Editable) | pre-consult |
| `SOAPNOTE_PRECONSULT_COMPLETE` | Pre-Consult (Complete) | pre-consult |
| `SOAPNOTE_CONSULT_INTERVIEW` | Visit Note (Interview) | consult (provider) |
| `SOAPNOTE_CONSULT_MULTI_LLM_ASSESSMENT` | Visit Note (Multi-LLM Assessment) | consult (AI) |
| `SOAPNOTE_CONSULT_EDIT_SOA` | Visit Note (Editable) | consult (not seen in recent data) |
| `SOAPNOTE_CONSULT_EDIT_SOAP` | Visit Note (Generation) | consult |
| `SOAPNOTE_CONSULT_PLAN_FINALIZED` | Visit Note (Plan Finalized) | consult |
| `SOAPNOTE_CONSULT_COMPLETE` | Completed | signed |
| `SOAPNOTE_CLOSED` | Closed | approved/closed |
| `SOAPNOTE_CANCELLED` | Cancelled | terminal |

**Observed transitions** (2,388 raw rows = 600 notes, consecutive distinct states, counts): Start→Visit Note
(Interview) 257 · Visit Note (Interview)→Generation 269 · Generation→Plan Finalized 221 · Start→Pre-Consult (Interview)
196 · Pre-Consult (Interview)→Pre-Consult (Editable) 182 · Pre-Consult (Editable)→Pre-Consult (Complete) 146 ·
Pre-Consult (Complete)→Visit Note (Interview) 133 · Plan Finalized→Completed 153 · Completed→Closed 44 ·
Visit Note (Interview)→Multi-LLM Assessment 59 · Multi-LLM Assessment→Generation 29 · Start→Cancelled 42 · Plan
Finalized→Cancelled 8 · Pre-Consult (Interview)→Cancelled 6 · Generation→Multi-LLM 7 · Multi-LLM→Plan Finalized 7 ·
Completed→Multi-LLM 5 · Generation→Completed 5 · Plan Finalized→Multi-LLM 4 · Visit Note (Interview)→Cancelled 3 ·
Multi-LLM→Completed 3 · Pre-Consult (Editable)→Cancelled 2 · Multi-LLM→Cancelled 2 · Generation→Cancelled 1 ·
Pre-Consult (Complete)→Cancelled 1 · Start→Pre-Consult (Editable) 1 · Generation→Pre-Consult (Complete) 1 ·
Cancelled→Pre-Consult (Editable) 1 (a reopened cancellation). All notes begin at Start; ends observed: Completed 112,
Start (never progressed) 104, Cancelled 64, Plan Finalized 63, Generation 63, Visit Note (Interview) 59, Closed 44,
Pre-Consult (Editable) 36, Multi-LLM 34, Pre-Consult (Complete) 13, Pre-Consult (Interview) 8.

Who triggers (from the permission catalogue + visit-note group): pre-consult steps — users with
`SERVICEINSTANCE_ACTION_PRE_CONSULT` (MA, HP); consult/generation/plan — `SERVICEINSTANCE_ACTION_CONSULT` (HP; other
providers' notes need `SOAPNOTE_ACTION_APPROVE_OTHER_PROVIDERS`); Completed = sign (`SOAPNOTE_SIGN_RECORD`, HP);
Closed = approve (`SOAPNOTE_ACTION_APPROVE_OWN` / `…_OTHER_PROVIDERS`, Note Closer / Supervising Provider); the
Multi-LLM state is entered by the AI assessment run; Cancelled follows the service cancellation.

- **UX notes:** a 15-column timestamp pivot is hard to read; a per-note timeline (or funnel/cycle-time analytics:
  median time per stage, drop-offs) would serve the purpose ("track and analyze") far better.
- **Kit mapping:** `dataTable`; **NEW: stageTimeline** (per-record stage chips with timestamps) and `chart`
  (funnel) for the redesign.

## Flows

### F1 — Permission check (front end) and route guard

```mermaid
flowchart TD
  A[User signs in] --> B[JWT payload: roles, permissions, serviceInstanceTransitions<br/>stored in localStorage.user]
  B --> C{Navigate to route}
  C --> D{Patient-only user?}
  D -- yes --> E["/auth/login?patientPortal=1"]
  D -- no --> F{route.data.permission set?}
  F -- no --> G[Open page]
  F -- yes --> H{hasPermission: SUPER_ADMIN<br/>or holds any listed key?}
  H -- yes --> G
  H -- no --> I{landing route ≠ current?}
  I -- yes --> J[Redirect to landing route<br/>RC → /visits, MA/HP → /service-instances,<br/>Note Closer → approval, else first allowed menu]
  I -- no --> K[Cancel navigation]
  G --> L{Control on page}
  L -- hasPermission --> M[SA always sees it]
  L -- hasStrictPermission --> N[Only an explicit grant counts<br/>e.g. AUDIT_READ_ONLY_ACCESS]
  L -- isSuperAdmin --> O[SA-only tools]
```

### F2 — Settings tab list

```mermaid
flowchart LR
  A[15 base tabs] --> B{dev/local build?} -- yes --> B1[+ Developer Tools]
  B --> C{VIEW_CITIES?} -- yes --> C1[+ Cities]
  C --> D{EXPORT_PATIENT_EHI or EXPORT_TENANT_EHI?} -- yes --> D1[+ EHI Export]
  D --> E{AUDITTRACES_READ_RECORD?} -- yes --> E1[+ Audit Logs]
  E --> F{isSuperAdmin?} -- yes --> F1[+ Permission Matrix, User Permissions,<br/>Notification Deliveries, Clinic Holidays,<br/>User Preference Defaults, AI Models,<br/>AI Model Analysis, Custom Added Lab Tests]
  F --> G[Filter: keep base tab only if hasPermission SETTINGS_TAB_x]
  G --> H[Active tab = first, or ?tab alias for Custom Added Lab Tests]
```

### F3 — Create / edit a role (current product) and the gap

```mermaid
flowchart TD
  A["/dashboard/roles"] --> B["+ Add Role"] --> C[Drawer: Name, Description, Role Type,<br/>flat multi-select of 218 permission codes]
  A --> D[Row click → Edit] --> E[Drawer pre-filled<br/>⚠ permissions box EMPTY]
  C --> F{valid?} -- no --> G[Toast: Please fill all required fields.]
  F -- yes --> H[POST /role/module] --> I[Toast: Role created successfully → reload]
  E --> J[Update → PATCH /role/module/:id<br/>permissions = what is in the box]
  J --> K[⚠ role loses all grants if not re-picked]
  I --> L[Users get the change at next sign-in]
  J --> L
```

### F4 — Per-user extra permissions (User Permissions tab)

```mermaid
flowchart TD
  A[Settings › User Permissions] --> B["Search staff (grantable-staff)<br/>Super Admins listed but disabled"]
  B --> C[Column per staff member]
  C --> D{permission inherited from a role?}
  D -- yes --> E[Checked + locked, tooltip 'Via role: …']
  D -- no --> F[Toggle direct grant → dirty counter 'N unsaved']
  F --> G{Prerequisite missing?} -- yes --> H[Amber 'No effect' cell + tooltip 'also needs …']
  F --> I[Save changes → PUT /users/:id/direct-permissions per dirty user]
  I --> J[Toast: Saved N users — changes apply at next sign-in]
  F --> K[Discard → reload state]
```

### F5 — System lab test creation (catalogue-first) and custom lab test review

```mermaid
flowchart TD
  A[Add System Lab Test] --> B[Click 'select system lab test']
  B --> C[Search ≥2 chars: name or LOINC]
  C -- found --> D[Pick → Name + LOINC + catalogue link]
  C -- not found --> E[Add Custom Lab Test dialog]
  E --> F{LOINC already exists?} -- yes --> G[Use existing entry / keep mine]
  F -- no --> H[POST /lab-order/catalog/custom → PENDING_REVIEW entry<br/>super admins e-mailed]
  H --> D
  D --> I["Optional: ✨ Generate Results (AI) / add results / specimen types"]
  I --> J[Create → POST /orderable]
  H --> K[Settings › Custom Added Lab Tests › Review]
  K --> L[Approve → PATCH …/approve → APPROVED]
```

```mermaid
stateDiagram-v2
  [*] --> PENDING_REVIEW: clinician adds custom lab test
  PENDING_REVIEW --> APPROVED: Super Admin › Approve
  PENDING_REVIEW --> PENDING_REVIEW: used on orders while pending
  APPROVED --> [*]
```

### F6 — Service catalog entry

```mermaid
flowchart TD
  A["+ Add service"] --> B[Name, Price, Service Type]
  B --> C{Type}
  C -- Consultation --> D["Consultation Type Sick/Well required,<br/>Duration required (default 30), CPT optional"]
  C -- Lab/Imaging/Procedure/Vaccination --> E["Pick orderable of that type (required on create),<br/>CPT required"]
  C -- Other --> F[CPT required]
  D & E & F --> G[Create → POST /service] --> H[Service selectable on encounters;<br/>orderable shows 'Supported At Our Lab: Yes']
  I[Row menu: Mark as Test/Normal] --> J[Confirm → PATCH isTestService]
```

### F7 — CPT price cell (auto-save)

```mermaid
stateDiagram-v2
  [*] --> Viewing
  Viewing --> Editing: click cell (needs EDIT_CPT_INSURANCE_PRICING)
  Viewing --> Viewing: click without permission / snackbar 'You do not have permission to edit pricing'
  Editing --> Viewing: Esc (discard)
  Editing --> Saving: blur / Enter / Tab / arrow
  Saving --> Viewing: value > 0 → POST upsert
  Saving --> Viewing: empty / 0 / '—' → DELETE price
  Saving --> Viewing: invalid → 'Invalid price value' (discard)
  Viewing --> Saving: Del on selected cell (clear)
```

### F8 — Service instance state machine (manual transitions by role; system transitions dashed in text)

```mermaid
stateDiagram-v2
  [*] --> NEW: service added / appointment booked
  NEW --> CONFIRMED: SA RC MA HP
  NEW --> DECLINED: SA RC HP
  NEW --> CANCEL: SA RC HP
  NEW --> ERROR: SA RC
  CONFIRMED --> NEW: SA RC
  CONFIRMED --> IN_PROGRESS: SA RC MA HP (also Pre-Consult/Consult)
  CONFIRMED --> CLOSED: SA MA
  CONFIRMED --> CANCEL: SA RC HP
  CONFIRMED --> ERROR: SA RC
  IN_PROGRESS --> COMPLETE: SA RC MA HP
  IN_PROGRESS --> CLOSED: SA RC
  IN_PROGRESS --> CANCEL: SA RC MA HP
  IN_PROGRESS --> ERROR: SA RC
  COMPLETE --> CLOSED: SA RC
  DECLINED --> NEW: SA RC (also Convert to Cash)
  CONFIRMED --> COMPLETE: system (observed)
  COMPLETE --> IN_PROGRESS: system (observed, re-open)
  COMPLETE --> CONFIRMED: system (observed)
  CANCEL --> [*]
  CLOSED --> [*]
  ERROR --> [*]
```

Appointment: `[*] → NEW → CANCELED | NO_SHOW` (observed `NEW→CANCELED`).

### F9 — Visit-note state machine (observed paths)

```mermaid
stateDiagram-v2
  [*] --> START
  START --> PRECONSULT_INTERVIEW: pre-consult (MA/HP)
  START --> CONSULT_INTERVIEW: consult directly (HP)
  START --> CANCELLED
  PRECONSULT_INTERVIEW --> PRECONSULT_EDIT
  PRECONSULT_EDIT --> PRECONSULT_COMPLETE
  PRECONSULT_COMPLETE --> CONSULT_INTERVIEW
  CONSULT_INTERVIEW --> MULTI_LLM_ASSESSMENT: AI assessment
  CONSULT_INTERVIEW --> CONSULT_EDIT_SOAP: generation
  MULTI_LLM_ASSESSMENT --> CONSULT_EDIT_SOAP
  MULTI_LLM_ASSESSMENT --> PLAN_FINALIZED
  CONSULT_EDIT_SOAP --> PLAN_FINALIZED
  CONSULT_EDIT_SOAP --> MULTI_LLM_ASSESSMENT
  PLAN_FINALIZED --> CONSULT_COMPLETE: sign
  PLAN_FINALIZED --> MULTI_LLM_ASSESSMENT
  CONSULT_COMPLETE --> CLOSED: approve
  CONSULT_COMPLETE --> MULTI_LLM_ASSESSMENT: rare re-run
  PRECONSULT_INTERVIEW --> CANCELLED
  PRECONSULT_EDIT --> CANCELLED
  CONSULT_INTERVIEW --> CANCELLED
  PLAN_FINALIZED --> CANCELLED
  CANCELLED --> PRECONSULT_EDIT: rare re-open
  CLOSED --> [*]
```

### F10 — EHI export job

```mermaid
stateDiagram-v2
  [*] --> PENDING: start (reason required for bulk)
  PENDING --> PROCESSING
  PROCESSING --> COMPLETED: archive ready (Download)
  PROCESSING --> FAILED: failureMessage
  PENDING --> CANCELLATION_REQUESTED: Cancel export
  PROCESSING --> CANCELLATION_REQUESTED: Cancel export
  CANCELLATION_REQUESTED --> CANCELLED
  COMPLETED --> EXPIRED: archive expires (~7 days)
```

### F11 — Notification delivery

```mermaid
stateDiagram-v2
  [*] --> PENDING
  PENDING --> SENT
  PENDING --> FAILED
  PENDING --> SKIPPED
  PENDING --> CANCELLED
  PENDING --> SUPERSEDED
  FAILED --> SUPERSEDED: Resend (confirm) — a new PENDING attempt joins the retry chain
```

### F12 — Result option set / AI model lifecycles

```mermaid
stateDiagram-v2
  state "Option set" as OS {
    [*] --> Active
    Active --> Inactive: toggle
    Inactive --> Active: toggle
    Active --> Deleted: custom set, unused (409 if used)
  }
  state "AI model" as AM {
    [*] --> Current
    Current --> Obsolete: tick Obsolete (still callable)
  }
```

## Entities

Types: `uuid` ids unless stated; "req" = required in the UI form; enums are exact stored values.

**Role**
| Field | Type | Req | Enum / notes | Relation |
|---|---|---|---|---|
| id | uuid | | | |
| name | string | yes | free text; system roles SCREAMING_SNAKE | unique *(inferred)* |
| description | string? | | | |
| roleType | enum | yes | `MEDICAL`, `NON_MEDICAL` | |
| permissions | Permission[] | | via grants (`/role/permission-matrix` → `grants{roleId:[permissionId]}`) | many-to-many Permission |
| creatorId | uuid | | sent on create | User |

**Permission**
| Field | Type | Notes |
|---|---|---|
| id | uuid | |
| name | string | code, e.g. `SETTINGS_TAB_RESULTS` (218 rows; one junk row "12") |
| description | string | free text |
| permissionGroup | enum | `DASHBOARD`, `APPOINTMENT`, `AVAILABILITY`, `PATIENT`, `CONSULTATION`, `CLINIC`, `HUB`, `EMPLOYEE`, `STAFF`, `USER`, `SETTINGS`, `INVENTORY`, `RPM_AI` |
| *(UI catalogue, front end only)* | | module, sub-group, plain label, needs[] (any-of groups), includedIn, restrictive flag |

**UserDirectPermission** — `userId` → `permissionIds[]` (extra grants on top of roles; `GET /users/direct-permissions`,
`PUT /users/:id/direct-permissions`). **User session payload**: `userId, email, firstName, lastName, fullName, isActive,
roles[], permissions[] (effective), serviceInstanceTransitions{state:[state]}, phoneNumber`.

**Orderable** (system lab/imaging/procedure/vaccination test)
| Field | Type | Req | Notes |
|---|---|---|---|
| orderableId | uuid | | |
| name | string | yes | for LAB/PROCEDURE comes from the catalogue pick |
| abbr | string? | | |
| orderableType | enum | yes | `LAB`, `IMAGING`, `PROCEDURE`, `VACCINATION` |
| labTestCode | string? | LAB | LOINC |
| globalLabTestCatalogId | uuid? | LAB (create) | → GlobalLabTestCatalog |
| procedureCode | string? | | SNOMED (PROCEDURE) |
| globalProcedureCatalogId | uuid? | | |
| ccsId | string? | | (unused in UI) |
| specimenTypes | [{typeCode, typeDisplay}] | | LAB only; empty = any |
| resultables | Resultable[] (ordered) | | not for VACCINATION |
| Service | Service[] | | back-reference → "Supported At Our Lab" |
| createdAt | datetime | | |

**Resultable** (result definition / analyte)
| Field | Type | Req | Notes |
|---|---|---|---|
| resultableId | uuid | | |
| name | string | yes | non-blank |
| abbr | string? | | |
| loincCode | string? | | |
| resultValueType | enum | yes | `QUANTITY` (default), `STRING` ("Text"), `CODEABLE_CONCEPT` ("Coded value"); locked once results exist |
| optionSetId | uuid? | if coded | → ResultOptionSet |
| resultUnit | string? | | display unit (from UCUM) |
| resultUnitCode | string? | | UCUM code |
| referenceRangeText | string? | | only when no numeric range |
| normalLow, normalHigh, warnLow, warnHigh | number? | | warnLow ≤ normalLow ≤ normalHigh ≤ warnHigh |
| isCreatable, loincCandidates, resultUnitCodeCandidates | | | AI-generation helpers |

**ResultOptionSet** — `optionSetId, name (req), description?, isActive, isSystem, items[]`; **ResultOptionItem** —
`optionItemId, code (SNOMED, unique in set, immutable once saved), display, orderNo, isActive`.

**GlobalLabTestCatalog** — `globalLabTestCatalogId, name, labTestCode (LOINC), labCorpCode?, labCorpDisplayName?,
source (system | custom), status (PENDING_REVIEW | APPROVED), details{abbr, resultables[]} (custom), createdAt,
createdByName, approvedAt, approvedByName`.

**CommonLabOrderGroup** — `commonLabOrderGroupId, name (req), orderNo, items[{globalLabTestCatalogId,
globalLabTestCatalog}]` (ordered).

**DiagnosisSearchKeyword** — `id, keyword (req), mappings[{icd10SerialNo, icd10Code{icd10Code1, longName}}]` (ordered).

**CptCode** — `cptCodeId, code (req), description (req)`.
**CptCodeInsurancePrice** — `cptCodeId, insuranceCompanyId, price (> 0; 0/empty = no row)`; matrix view
`{insuranceCompanies[{id, payName}], cptCodes[], matrix[{cptCodeId, code, description, prices{}}]}`.

**Service** (catalog)
| Field | Type | Req | Notes |
|---|---|---|---|
| serviceId | uuid | | clinic-scoped (reloads on clinic switch) |
| name | string | yes | |
| price | number? | | 0 sent as null |
| serviceType | enum | yes | `CONSULTATION`, `LAB`, `IMAGING`, `PROCEDURE`, `VACCINATION`, `OTHER`; immutable after create |
| consultSubType | enum? | if CONSULTATION | `SICK_VISIT`, `WELL_VISIT` |
| orderableId | uuid? | for orderable types | → Orderable of matching type; immutable after create |
| cptCodeId / cptCodes | uuid | for non-consultations (UI) | → CptCode (single) |
| duration | int (minutes)? | for CONSULTATION | default 30 |
| description | string? | | |
| isTestService | bool | | toggled via "Mark as Test/Normal" |

**ServiceCptCode** (legacy) — `serviceCptCodeId, serviceId, cptCodeId, isPrimary`. **Services** (legacy) —
`servicesId, serviceName, serviceCost, departmentId`. **Department** — `deparmentId, departmentName`.

**ExternalProvider** — `externalProviderId, firstName*, lastName*, email*, phoneNumber*, address, stateId, cityId,
zip, specialtyId (→ Specialty), npi (10 digits), dea (2 letters + 7 digits), createdAt`.

**AiModel** — `aiModelId, alias* (≤128, [A-Za-z0-9._-]), provider* (OPENAI | ANTHROPIC | GEMINI | VERTEX | DEEPSEEK |
PERPLEXITY | GROQ | GROK), providerModelName? (null when equal to alias), capabilities[] (TEXT_GENERATION,
STRUCTURED_OUTPUT, VISION, AUDIO_TRANSCRIPTION, EMBEDDING, TOOL_CALLING, STREAMING, REASONING, WEB_SEARCH),
contextWindow?, maxOutputTokens?, obsolete (bool), config (JSON object?)`. **AiCallLog** (analytics) — `aiCallLogId,
when, model, provider, operation/endpoint, inputTokens, outputTokens, status (success|error), error`.

**EhiExportJob** — `ehiExportJobId, jobType (SINGLE_PATIENT | SELECTED_PATIENTS | ALL_PATIENTS), patientCount,
status (PENDING | PROCESSING | CANCELLATION_REQUESTED | COMPLETED | FAILED | CANCELLED | EXPIRED), failureMessage,
reason, requestedByName, createdAt, expiresAt`.

**NotificationDelivery** — `id, channel (INBOX | EMAIL | SMS), status (PENDING | SENT | FAILED | SKIPPED | CANCELLED |
SUPERSEDED), statusReason, statusReasonDetail, statusChangedAt, recipientType (PATIENT | PROVIDER |
SUPERVISING_PROVIDER | RECEPTIONIST | BILLING_ADMIN | ADMIN | STAFF | SUPERVISOR | USER | OTP_RECIPIENT | UNKNOWN),
recipientTarget, attemptCount, pushEnabled, deviceDeliveries[{outcome ACCEPTED | TOKEN_INVALID | TRANSIENT_ERROR,
fcmErrorCode, providerMessageId, first/last attempted}], createdAt` → **NotificationDeliveryGroup** `{policyKey,
templateVersion, audienceKey, status}` → **NotificationEvent** `{eventType, referenceType, occurredAt}`.

**AppointmentServiceInstanceStateTransition** — `transitionId, fromState?, toState?, appointmentFromState?,
appointmentToState?, reason?, transitionTimestamp, serviceInstance?, appointment?` (no actor).
**SoapNoteStateTransition** — `soapNoteId, state (12 values above), transitionTimestamp, soapNote` (no actor).

**ClinicHoliday** — `clinicHolidayId, clinicId*, holidayName*, date*, holidayType (FULL_DAY | PARTIAL_DAY), startTime,
endTime, repeatYearly, notes`. **UserUiPreference system defaults** — navbar style, header/button colours, form/preview
ratio, consult layout splits, HPI format, orders & results view, SOAP forms view, include screening.

## Reusable elements

Kit elements used by this group: `pageHeader` (banner variant for worklist pages), `dataTable` (every list; row
actions must be visible, not hidden behind a row click), `filters` (column filters, segmented status filters),
`dialog` (side sheet for every add/edit form, centred for confirmations), `field` (incl. phone/ZIP/NPI/DEA presets,
money, number-with-unit, JSON), `combobox` (single/multi, async search, dependent state→city), `choice`/`multiple`
(service type, capabilities), `tabs` (segmented: Under Review / Approved / All), `status` (Active/Inactive,
System/Custom, Healthy/Unhealthy, job and delivery statuses), `emptyState`, `pagination`, `chart` + KPI tiles
(AI analytics), `meter` (mic level), `facts` (review dialogs), `accordion` (matrix groups).

### NEW: permissionMatrix
- **Purpose:** view and edit what each subject (role or user) can do, grouped by product area, with dependency
  awareness. Replaces both the flat permission multi-select of the role drawer and the read-only matrix.
- **Key props:** `catalog` (modules → groups → permissions with `code`, `label`, `description`, `needs: string[][]`
  (all-of any-of), `includedIn`, `restrictive`), `subjects` (roles or users, with `abbr`, `label`, `sub`),
  `grants` (subject → set), `inherited` (subject → permission → source roles, users mode), `mode`
  (`view` | `editRoles` | `editUsers`), `onSave(diff)`, `superSubjectsHidden` (e.g. Super Admin).
- **Behaviour:** module sidebar with counts (All / One), sub-group chips; column picker ("Roles shown" / staff
  search) + "All roles"; global search over code/label/description that expands matching groups and shows per-module
  hit counts; collapsible group rows with tri-state "grant all / revoke all" per column; per-column "granted/shown"
  summary; cell states **granted, not granted, inherited (locked, tooltip source), changed (unsaved), no effect
  (granted but prerequisite missing, tooltip what is missing)**; restrictive permissions flagged ("takes capability
  away"); dirty counter + Discard + Save (diff only); "applies at next sign-in" notice; compare two subjects;
  export CSV.
- **Variants:** compact (one subject, checklist form, for a role drawer), wide (many subjects), read-only.
- **States:** loading, load error with retry, empty search ("No permissions match …"), no subjects selected
  ("Pick one or more …"), saving, partial-save failure.
- **A11y:** real `<table>` with row/column headers; checkboxes labelled "<code> for <subject>"; tri-state group
  boxes with `aria-checked="mixed"`; keyboard: arrows move between cells, Space toggles, Shift+Space toggles group;
  tooltips reachable by focus.
- **Reuse:** any SaaS admin (team roles, API scopes, feature flags per plan, clinic-level overrides), every
  SOLACE app with RBAC.

### NEW: settingsShell
- **Purpose:** one admin home that groups many tools: grouped left navigation + content panel, deep-linkable.
- **Key props:** `sections: [{group, items: [{id, label, icon, description, badge?, visibleWhen}]}]`, `activeId`
  (URL-synced: `/settings/:id`), `search` (filter nav items), `onLeaveGuard` (unsaved-changes prompt).
- **Behaviour:** sticky grouped nav (e.g. *Access* — Roles, Permission matrix, User permissions; *Clinical code
  sets* — Lab/Imaging/Procedure/Vaccination catalogues, Lab catalogue, Results, Option sets, CPT codes, Diagnosis
  keywords, Common lab requisition, Custom lab review; *Billing* — Service catalogue, CPT pricing; *Integrations &
  health* — System health, Fax testing, Notification deliveries; *AI* — Models, Analytics; *Compliance* — Audit logs,
  EHI export, State-transition logs; *Clinic* — Holidays, Departments, Cities, UI defaults); per-item permission
  filter; per-item badge (e.g. pending custom lab tests); collapses to a select/drawer on phones; remembers last tool.
- **States:** no permitted items → empty state explaining which permission is needed; loading panel; error panel.
- **A11y:** `<nav aria-label="Settings">` with `aria-current="page"`, distinct icons per item, keyboard navigation,
  focus moves to the panel heading on change.
- **Reuse:** every SOLACE app's admin/settings area; account settings in consumer apps.

### NEW: codeSetTable
- **Purpose:** manage a reference/code list (CPT codes, departments, cities, lab catalogue mappings, AI models,
  orderables) with consistent add/edit/deactivate, search, filters and usage.
- **Key props:** `entity`, `columns` (code, label, system/custom, status, usage count), `form` (fields for the side
  sheet), `codeFormat` (regex + example, e.g. CPT `^\d{4}[0-9A-Z]$`), `uniqueBy`, `filters` (type, status,
  "unmapped"), `rowActions` (edit, duplicate, deactivate/reactivate, view usage), `bulk` (import CSV, export),
  `systemLocked` (system rows editable but not deletable).
- **Behaviour:** visible action column (not row-click menus); inline "Add" opening a side sheet; duplicate
  detection before save; soft-delete/deactivate instead of delete; usage drawer ("used by 12 services, 3 price
  rows"); remembers page size; optimistic refresh.
- **States:** loading skeleton, empty ("No CPT codes yet" + Add), no results for search/filter, error, read-only
  (no write permission → actions hidden, not failing on save).
- **A11y:** table semantics, sortable headers with `aria-sort`, row actions as a labelled menu button.
- **Reuse:** every master-data list in SOLACE (insurances, payment methods, specialties, visit reasons …).

### NEW: transitionTableEditor
- **Purpose:** show and edit a state machine's allowed transitions and who may trigger them (the reference app only
  shows a history log and hides the rules in the login payload).
- **Key props:** `states: [{code, label, tone, terminal?}]`, `actors` (roles), `rules: [{from, to, actors[],
  guard?: text, systemOnly?: bool, requiresReason?: bool}]`, `mode` (`matrix` from×to with role chips per cell |
  `list` grouped by from-state | `diagram`), `onChange`.
- **Behaviour:** from × to grid; each cell lists allowed roles as chips (add/remove), system-only transitions shown
  dashed and locked; validation (unreachable states, terminal states with exits, states without exit); "test as
  role" preview (which buttons a role will see in each state); paired history view (filter by from/to, actor, date)
  with an **actor** column.
- **States:** read-only (no permission), dirty/unsaved, validation warnings, saving.
- **A11y:** grid with row/column headers ("from NEW to CONFIRMED"), chips removable by keyboard, diagram has a
  text alternative (the list mode).
- **Reuse:** service-instance, appointment, visit-note, specimen, claim, order, custom-lab-review, EHI-job machines;
  any workflow app (orders, tickets, bookings).

### Other NEW elements needed by this group
| Element | Purpose | Key props / behaviour | Reuse |
|---|---|---|---|
| **rowMenu** | visible "⋯" row action menu replacing the hidden click-anywhere context menu | items with icon, label, permission, confirm config; keyboard accessible | every `dataTable` |
| **codePicker** | search dialog for coded concepts (LOINC, SNOMED, ICD-10, UCUM, CPT) with suggestions, "no code", "search all codes", current selection, and an empty-state action ("add custom …") | `source`, `minChars` (2), `columns`, `suggestions`, `onPick`, `emptyAction` | orders, results, diagnoses, services |
| **inlineGridEditor** | edit a short list of structured rows inline (results of an orderable) with reorder, multi-select delete, per-cell pickers, missing-value flags | `columns` (text/number/readonly/candidate), `rowActions`, `onReorder`, `crud` | result lists, option items, line items |
| **spreadsheetGrid** | keyboard-first editable matrix (CPT × payer prices) | sticky header/first column, Enter/Tab/arrows/Esc/Del, per-cell saving spinner, **undo + change log**, explicit save or autosave with toast, cell validation (currency, max) | fee schedules, rates per plan, inventory counts |
| **healthCheckGrid** | dependency status cards | `checks [{key, label, group, run()}]`, last-checked relative time, per-card and "check all", tooltip error, history | ops pages in every app |
| **jobQueueTable** | long-running jobs list with polling (backoff), status, expiry, download/cancel | `fetch`, `activeStatuses`, `pollMs`, `rowActions` | exports, imports, report generation |
| **requisitionCanvas** | paged multi-column grouped list designed like a printed requisition, drag-and-drop within/between groups | `groups`, `rowsPerColumn` (20), `columnsPerPage` (4), `onReorder` | lab requisitions, printable order sets, menus |
| **groupedListEditor** | groups (keyword) with ordered children (ICD-10 codes), per-group add/rename/delete, search across group or child fields with field chips | `groups`, `childColumns`, `searchFields` | favourites, order sets, synonyms |
| **orderedOptionListEditor** | ordered option rows with locked saved rows, active toggles, reorder, unique-code validation | `items`, `picker`, `lockSaved` | answer lists, dropdown option sets |
| **rangeField** | low–high numeric pair(s) with ordering validation and units | `pairs: [normal, warning]`, `unit`, messages | reference ranges, vitals thresholds, price ranges |
| **duplicateGuardBanner** | inline "did you mean the existing X?" resolution before creating a record | `match`, actions (use existing / mine is different / add to this order) | custom lab tests, patients, providers |
| **attemptTimeline** | ordered list of delivery/retry attempts with outcome details and a retry action | `attempts`, `onRetry` | notifications, webhooks, fax sends |
| **stageTimeline** | per-record stage chips with first-reached timestamps and durations | `stages`, `timestamps` | visit-note progress, order lifecycle, onboarding |

## Open questions

- **Writes were never exercised** (look-only): role/user-permission saves, orderable/result/option-set/CPT/service
  saves, price auto-save, approvals, EHI export start — their server-side validation messages and side effects
  (e-mails, audit entries) are from code only.
- **Fax Testing tab** could not be opened: the guard swallows clicks on any control whose text contains "fax";
  documented from code.
- **Backend authorisation for roles**: `GET /role` works for a receptionist and the Add/Edit drawers open; whether
  `POST/PATCH /role/module` is restricted to Super Admin could not be verified (no write allowed). `GET /permission`
  is restricted ("Super admin only").
- **Where the service-instance transition rules are configured** — they arrive in the login payload per user, but no
  UI or endpoint for editing them was found (only the history log). `SERVICEINSTANCESTATETRANSITION_*` and
  `SOAPNOTESTATETRANSITION_*` CRUD permissions suggest backend-only management.
- **Visit-note transition guards** (exact conditions, e.g. signing requires billable ICD-10 codes, plan finalised)
  belong to the visit-note group; here they are inferred from the permission catalogue and observed sequences.
  `SOAPNOTE_CONSULT_EDIT_SOA` ("Visit Note (Editable)") never appears in recent data.
- **`/dashboard/stats`** showed "0 records" for SA in our session while the Settings tab listed 4,493 — unclear if
  a load error or a different query.
- **Per-role coverage:** RC observed (Settings 18 tabs, Roles page with Add Role, Permissions page refused by the API,
  Service catalog, CPT pricing redirect to `/dashboard/visits`, Notification Deliveries page opens with a 502 from the
  API); MA observed only for the Settings tab list (17 tabs) — its Service catalog and CPT pricing loads timed out on
  the overloaded dev site; HP not observed (the run stalled) — HP rows are computed from its JWT permissions + code
  (expected: Settings 17 tabs, Service catalog redirected, CPT pricing redirected).
- **Menu placement** of `/dashboard/roles` and `/dashboard/permissions`: no visible menu entry was found; only the
  profile menu's Settings and the Administration/More menus (shell group) link into this group.
- **partner EHR**, **EzClaim**, **ScriptSure**, **LabCorp** integrations are only seen through health checks, sync chips
  and field names; their contracts are outside this group.
- Data quality: many junk/test records (roles "12", "Test123"; CPT "tyui"; absurd prices) — the new product's seed
  data must not copy them.

