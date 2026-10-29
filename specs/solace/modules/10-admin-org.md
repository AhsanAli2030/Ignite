# Administration: organisation and master data

> Part of the SOLACE Clinic spec ([README](../README.md)). Written from a look-only exploration of the reference app (28 Oct 2026); *(from code)* = read from its front-end code, *(inferred)* = an action not executed.

> Scope: Hubs, Clinics (+ clinic holidays link), Insurances (payer master), Consultants, Staff (employees, users,
> roles, clinic assignment, licenses, create-user dialog, grantable staff, test users), Departments, States, Cities,
> Payment devices, the occupational (ODH) industry/occupation catalogs, and the generic admin patterns these screens
> share (worklist shell, general table, row context menu, centred "drawer" form, details dialog, confirm dialogs,
> generic record/array form, generic import dialog). Sources: live look-only session as `superadmin`
> (+ receptionist / medical assistant / provider for access checks), and the compiled front-end code
> (*(from code)*). Personal data (names, phones, e-mails, addresses) is never copied — formats only.

## Overview

**What it is for.** This group holds the organisation structure and the reference ("master") data every other
module depends on:

- **Organisation tree** — `Hub` (a regional grouping with its own admin, bound to one US state) → `Clinic` (a
  practice location belonging to exactly one hub; carries address, timezone, contact, billing/supervising provider,
  billing-system facility, lab account numbers, e-prescribing practice id, payment location id, review link, remote
  monitoring program flags) → staff assignments (`Employee ↔ Clinic` many-to-many).
- **People** — `User` (login identity: name, e-mail, phone, DOB, address, active flag, test flag, last login, roles)
  and its `Employee` record (employee type STAFF or CONSULTANT, staff type, DEA, NPI, specialty, licenses,
  billing-system physician links, e-prescribing user e-mail, clinic assignments). Consultants are employees of type
  CONSULTANT with a consultant role (GP / Specialist) and a specialty.
- **Payer master** — insurance companies are **synced from the billing system (EZClaim)**, not typed in; the admin
  only restricts which clinics may use each payer.
- **Geography lookups** — `State` and `City` (city belongs to a state) feed every address picker in the product
  (patients, staff, consultants, hubs, clinics, licenses' issuing state).
- **Departments** — a flat name list ("clinic departments").
- **Payment devices** — card terminals bound to one clinic and one payment method; used by the encounter payment
  flow ("terminal" payments).
- **Occupational data (ODH)** — industry and occupation catalogs, *only* consumed as lookup dialogs inside the
  patient Social History "Employment" row (no admin screen of their own).

**Who uses it.** Almost exclusively the **Super Admin**. Receptionist and Medical Assistant can open Insurances,
Departments, States and Payment devices (receptionist also Cities) because their role grants the `VIEW_*`
permission — and since none of these screens checks a separate create/edit permission in the UI, those roles get
the same Add/Edit buttons as the Super Admin (the server is the only gate). Healthcare Provider sees none of them.

**How it connects to other modules.**
- Clinic switcher (top of the side rail) and every clinic-scoped list read the user's clinic assignments (kept
  client-side after clinic selection as `userClinics` + `selectedClinicId`, each clinic with id, name, timezone); the
  Staff list reloads whenever the selected clinic changes; the Insurances "Last synced" time re-renders in the newly
  selected clinic's timezone.
- Scheduling/availability use clinic timezone and Clinic Holidays (Settings tab, Super Admin only).
- Billing uses clinic billing provider, supervising provider, billing-system facility id, insurance payer ids and
  clinic↔payer assignment; payments use payment devices and the clinic "Payment Location ID".
- Orders use clinic lab account numbers (Labcorp / Quest); e-prescribing uses the practice id and staff user e-mail
  (ScriptSure); remote monitoring uses the clinic partner EHR program flags and the partner EHR sync status of clinics and
  employees.
- Roles/permissions screens (Settings) assign what each staff role can do; the "User Permissions" tab picks staff
  from `GET /users/grantable-staff`.
- RPM dashboard "Change Assignment" dialog picks a nurse/provider from `/employee` filtered by staff type.

**Navigation.** Collapsible left side rail (icons; expands with labels on hover, pin toggle) → **More** (`⋯`, chevron)
opens a **flyout panel** beside the rail with two captioned groups — **CLINICAL** (Specimens, Order note, Official
letter, Merge patients, CPT pricing; RPM only with the strict `RPM_AI_VIEW_DASHBOARD` permission) and **ADMINISTRATION** (blue caps caption): Hubs (`hub`), Clinics, Insurances
(`shield`), Staff (`badge`), Departments (`domain`), States (`map`), Cities (`location_city`), Services (service
catalog — other group), Payment devices (`point_of_sale`), Reports (other group); the current page is highlighted
*(observed)*. The
**Consultants** page has a route and permission but **no menu entry** (reachable only by URL). Each item is shown only
if the user holds its `VIEW_*` permission; the whole More menu hides when none of its children is allowed
*(from code: nav config)*. A user without the permission who types the URL is silently redirected to their role's
landing page (receptionist → Encounters, medical assistant / provider → Services) — no "access denied" message.

## Screen inventory

| Screen | Route / how to open | SA | RC | MA | HP | Kind |
|---|---|---|---|---|---|---|
| Hubs list | `/dashboard/hubs` · More › Administration › Hubs | ✓ | – | – | – | page |
| Hub form (create / edit) | "Create hub" button; row menu › Edit | ✓ | – | – | – | centred drawer (modal) |
| Hub details | row menu › View Details | ✓ | – | – | – | dialog |
| Create New User (from hub / clinic form) | "+" mini-button next to "Add Admin" | ✓ | – | – | – | dialog (nested) |
| Clinics list | `/dashboard/clinics` · More › Administration › Clinics | ✓ | – | – | – | page |
| Clinic form (create / edit) | "Add clinic"; row menu › Edit | ✓ | – | – | – | centred drawer |
| partner EHR-not-selected confirm | Clinic form › Create/Update with no RPM/CCM ticked | ✓ | – | – | – | confirm dialog |
| partner EHR sync status chip + menu | Clinic / Staff edit drawer header | ✓ | – | – | – | inline status + menu |
| Clinic details | row menu › View Details | ✓ | – | – | – | dialog |
| Clinic Holidays (related) | Settings › "Clinic Holidays" tab (Super Admin only) | ✓ | – | – | – | tab + drawer + month preview |
| Insurances list | `/dashboard/insurances` · More › Administration › Insurances | ✓ | ✓ | ✓ | – | page |
| Insurance edit (clinic assignment) | row menu › Edit (disabled for payers missing from billing system) | ✓ | ✓ | ✓ | – | centred drawer |
| Consultants list | `/dashboard/consultants` (URL only) | ✓ | – | – | – | page |
| Consultant form | "Create Consultant"; row menu › Edit | ✓ | – | – | – | centred drawer |
| Consultant details | row menu › View Details | ✓ | – | – | – | dialog |
| Staff list | `/dashboard/staff` · More › Administration › Staff | ✓ | – | – | – | page |
| Employee form (create / edit) | "Add staff"; row menu › Edit | ✓ | – | – | – | centred drawer |
| Staff details | row menu › View Details | ✓ | – | – | – | dialog |
| Mark Staff Inactive / Active confirm | row menu › Mark Inactive / Mark Active | ✓ | – | – | – | confirm dialog |
| Mark as Test / Normal Employee confirm | row menu (needs `VIEW_TEST_USER`) | ✓ | – | – | – | confirm dialog |
| partner EHR duplicate credential confirm | Employee create fails with `PARTNER_EHR_DUPLICATE_CREDENTIAL` | ✓ | – | – | – | confirm dialog |
| Departments list + form | `/dashboard/departments` | ✓ | ✓ | ✓ | – | page + centred drawer |
| States list + form | `/dashboard/states` | ✓ | ✓ | ✓ | – | page + centred drawer |
| Cities list + form | `/dashboard/cities`; also Settings › "Cities" tab | ✓ | ✓ | – | – | page + centred drawer |
| Payment devices list + form | `/dashboard/payment-devices` | ✓ | ✓ | ✓ | – | page + centred drawer |
| Grantable staff picker | Settings › User Permissions (staff source `/users/grantable-staff`) | ✓ | – | – | – | combobox source |
| Change Assignment (RPM) | RPM dashboard row action (uses staff lookups) | per RPM perms | | | | dialog |
| ODH industry / occupation lookup | Patient › Social History › Employment row › Industry / Occupation | per PHR perms | | | | lookup dialog |
| Generic record form / array form / import dialog | clinical sections (PHR master lists, visit note, orderables) | — | | | | shared components |

SA = Super Admin, RC = Receptionist, MA = Medical Assistant (role `NURSE_RN`), HP = Healthcare Provider.
"–" = route guard redirects to the role's landing page (observed in the role inventories).

**What each role's More menu offers in this group** *(nav config × token permissions; RC observed)*:
- **SA:** ADMINISTRATION › Hubs, Clinics, Insurances, Staff, Departments, States, Cities, Services, Payment devices,
  Reports (observed in the side-rail flyout).
- **RC:** ADMINISTRATION › Insurances, Departments, States, Cities, Services, Payment devices. *Observed:* the
  receptionist session renders the **top navigation bar** layout (horizontal links + "More ▾" dropdown) instead of the
  side rail — the navigation layout is a per-user UI preference; on Insurances RC sees **"Sync from EZClaim"** and the
  row menu **Edit**; on Payment devices "+ Add device" and **Edit**; on Cities "+ Add city" and **Edit**; `/dashboard/hubs`
  bounces to Encounters.
- **MA:** ADMINISTRATION › Insurances, Departments, States, Services, Payment devices (no Cities). *Observed:* top-bar
  layout too; Insurances shows the same Sync button and row menu **Edit**; `/dashboard/cities` bounces to Services.
- **HP:** no ADMINISTRATION group at all (only CLINICAL items). *Observed:* `/dashboard/departments` (and every other
  page of this group, per the inventory) bounces to Services.

### Permission keys behind access *(from code + session JWTs)*

| Key | Gate | SA | RC | MA | HP |
|---|---|---|---|---|---|
| `VIEW_HUBS` | Hubs route + menu | yes | no | no | no |
| `VIEW_CLINICS` | Clinics route + menu; also needed (with `VIEW_HUBS`, either one) to open *Create New User* | yes | no | no | no |
| `VIEW_INSURANCES` | Insurances | bypass | yes | yes | no |
| `VIEW_CONSULTANTS` | Consultants route (and, oddly, the Inventory module route) | yes | no | no | no |
| `VIEW_STAFF` | Staff | yes | no | no | no |
| `VIEW_DEPARTMENTS` | Departments (and the "stats" visit-note transition page) | bypass | yes | yes | no |
| `VIEW_STATES` | States | bypass | yes | yes | no |
| `VIEW_CITIES` | Cities route + Settings › Cities tab | yes | yes | no | no |
| `VIEW_PAYMENT_DEVICES` | Payment devices | bypass | yes | yes | no |
| `VIEW_TEST_USER` | Staff "Employee Type" column + Mark as Test/Normal action | yes | no | no | no |
| Super Admin role | Staff "Status" column (Active/Inactive) and Settings tabs "Clinic Holidays", "User Permissions", "Permission Matrix" | yes | no | no | no |
| `AUDIT_READ_ONLY_ACCESS` (strict) | "View only: block every save, send and delete; hide Administration"; also blocks *Create New User* | – | – | – | – |
| `CLINIC_ACCESS_ALL_CLINICS` | "Work across all clinics" (clinic switcher scope) | – | – | – | – |
| `CITIES_CREATE_RECORD` / `CITIES_UPDATE_RECORD`, `USER_READ`, `USER_UPDATE`, `CLINIC_READ_CLINIC`, `DOCTOR_READ`, `INSURANCE_INFO_READ` | server-side record permissions present in tokens; not checked by these screens' UI | | | | |

¹ "bypass": the Super Admin token does not list the key, but `hasPermission()` returns true for the `SUPER_ADMIN`
role. Note there are **no create/update/delete permission checks in any of these screens' UI** — anyone who can
open the page sees Add and Edit.

## Shared admin patterns (used by every screen below)

These are described once; each screen section only lists its differences.

### A. Worklist shell (page frame) — `app-worklist-shell` + `app-worklist-search`
- **Used by:** Hubs, Clinics, Insurances, Staff, Departments, States, Cities, Payment devices. *Not* by Consultants
  (older layout, see that section).
- **Layout (top→bottom):** dark navy **hero band** with page title (h1) and one-line subtitle on the left and
  "‹Selected clinic name› · ‹Weekday, Mon D›" meta on the right; a **toolbar row** overlapping the band bottom:
  full-width rounded search input with a magnifier icon and placeholder "Search ‹entity›", a clear "×" button that
  appears when text is present (Escape also clears), then the primary action button (navy, "+ ‹Add entity›") or,
  on Insurances, a muted "Last synced …" label and a ghost "Sync from EZClaim" button; below, a white rounded
  **card** containing the table. A `worklistFilters` slot exists but no admin screen uses it.
- **Search:** debounced 300 ms in the search box → resets to page 1 → server query `searchString=…`.
- **Today label:** browser-local `Intl` short weekday + month + day.

### B. General table — `lib-cc-general-table` (server-paged)
- **Config used by admin screens:** `pageSize 10`, `pageSizeOptions [5, 10, 25, 50]`, `showPagination`,
  `serialEnabled false`, `enableSearch / showColumnFilter / enableRefresh true` **but** on all worklist-shell
  screens a wrapper forces `hideChrome: true, title "", enableSearch false, showColumnFilter false,
  enableRefresh false` and sets an `entityLabel` ("hubs", "clinics", "insurances", "staff", "departments",
  "states", "cities", "devices") → the table's own header (title, search toggle, record count, refresh, column
  filter funnels) is hidden. Consequence: columns declared `filterable` (Staff Role/Status/Employee Type, Payment
  device Clinic/Payment method) **cannot actually be filtered** in the UI. *(from code)*
- **Header cells:** upper-case grey labels; sortable columns get a Material sort arrow (click toggles asc/desc/none)
  → server `sort=<column name>&order=asc|desc`. Optional per-column "sort menu" and filter funnel (`filter_list`
  icon, tooltip "Filter ‹Column›") exist in the component but are hidden by the wrapper.
- **Column filter menu (component capability, visible only on Consultants):** multi-select checkbox list of the
  distinct values (with a "Search" box when > 5 values; "No options available"), or date / date-range ("Start date",
  "End date") / time pickers depending on column type; active filters render as chips above the table
  "‹Column›: ‹value› ×" or "‹Column›: N values ×" with a "Clear All" button; filters go to the server as
  `filters={"<column name>":[values]}`.
- **Rows:** hover highlight; optional `getRowClass` (Insurances greys out rows whose payer is missing from the billing
  system). **Clicking anywhere on a row opens the row context menu at the pointer** (`rowClickOpensContextMenu`
  default true); **right-click does not** (rows bind only click/hover — observed: the browser's own menu appears);
  when `actionsColumn` is on (Payment devices) an "ACTIONS" column shows a "⋯" (`more_horiz`) button that opens the
  same menu anchored under the button. The clicked row turns light blue while its menu is open. There is **no row-click-to-open
  details**; every action goes through the menu.
- **Context menu (`app-context-menu`):** floating list (icon + label, optional keyboard-shortcut hint, dividers,
  sub-menus on hover), keyboard ↑/↓/Enter/Escape, flips to stay on screen, closes on outside click. Items can be
  disabled; multi-select items (`showOnMultiSelect`) exist but no admin screen enables row selection.
- **Empty state:** a `search_off` icon + the screen's `noDataMessage` ("No hub records found", "No clinic records
  found", "No insurance companies found", "No employee records found" (consultants), "No staff records found",
  "No deparment records found" [sic], "No state records found", "No city records found", "No payment devices found").
- **Loading:** spinner overlay inside the card. **Load error:** generic error dialog (see E) — Hubs uses a fixed
  "Error / Failed to load data / Close" dialog; the others show the HTTP error message (observed: the raw HTML of an
  upstream "502 Bad Gateway" page rendered inside the dialog when the API was down).
- **Footer:** "Showing ‹from›–‹to› of ‹total› ‹entityLabel›" (singularised when total = 1; "Showing 0 of 0 ‹label›"
  when empty), then "Per page" native `<select>` (5/10/25/50) and "‹" "›" buttons (disabled at the ends). There is
  **no page-number list, no first/last, no total pages, no export, no column chooser, no density toggle.**
  - Observed bug: the "Per page" select displays **5** while 10 rows are shown (the select's value is set before its
    options render). 
- **Paging API (all admin lists):** `GET /<resource>?page=<1-based>&per_page=<n>[&searchString=][&sort=&order=]
  [&filters=<JSON>]` → `{ records: [...], meta: { total, count, per_page, page, pages } }` *(observed)*.
- **Double fetch on sort** *(from code)*: the table emits both `sortChange` and a `tableEvent{type:"sortChange"}` and
  most pages handle both, so each header click fires two identical list requests.
- **Labels** *(observed)*: every text field shows two labels — the outer caption ("Name *") and a floating Material
  label made from the placeholder plus an asterisk ("Hub ABC*", "Enter your email*", "Phone number*"), so example text
  doubles as a label and required messages read "Hub ABC is required." / "Enter your email is required.".

### C. "Drawer" form shell (`app-*-form`) — actually a centred modal card
- Despite the class names (`booking-drawer-overlay/-container`) the form opens as a **centred card** (≈50 % of the
  viewport for hub/clinic/insurance/device, ≈70 % for employee/consultant, ≈30 % for the one-field lookups; max 90 vh,
  rounded 10 px, fade/scale-in) over a 40 % black backdrop; title styles differ (large bold blue on hub/clinic/
  employee/insurance, plain black on department/state/city/device). Clicking the backdrop **closes the form and
  discards input without warning** (no dirty check). Opened/closed through a drawer service keyed by id
  (`hub-form`, `clinic-form`, `employee-form`, `consultant-form`, `insurance-company-form`, `deparment-form`,
  `state-form`, `city-form`, `payment-device-form`).
- **Header:** title ("Create New Hub" / "Edit Hub", "Create Employee" / "Edit Employee", "Add Payment Device" /
  "Edit Payment Device" …), optional header actions (partner EHR sync chip on clinic/employee edit), and an
  icon-only close "×" (no aria-label).
- **Body:** scrollable; a 50 px spinner + shaded body while loading/saving.
- **Footer:** "Cancel" (stroked/plain) + primary "Create" / "Update" (or "Add" / "Update" for payment devices);
  the primary shows a 20 px spinner while saving. On Hub and Clinic the primary is **disabled while the form is
  invalid**; on Staff, Consultant, Department, State, City, Payment device it stays enabled and a click on an invalid
  form marks all fields touched and shows "Please fill all required fields." (toast or error dialog depending on
  screen). Enter key in a field does not submit (no form submit binding).
- **On success:** green toast "‹Entity› created successfully" / "‹Entity› updated successfully", form reset, drawer
  closes, list reloads (same page/sort/search). **On error:** HTTP error toast/dialog; Department/State/City/Clinic
  forms **reset the whole form on a failed save** (user input lost) *(from code)*.
- No unsaved-changes guard, no autosave, no keyboard shortcut, no "save & add another".

### D. Details dialog (`app-*-details-dialog`)
- Material dialog 800 px wide (max 90 vw / 90 vh). Title row: blue icon + "‹Entity› Details". Header block: large
  name, sub-line (state / hub / role badge), count badges on the right. Then sections separated by dividers, each with
  an icon + heading and a 2-column label/value grid (labels upper-case 12 px grey; values 16 px with a leading
  icon; phone and e-mail values blue but **not links**). Footer: single "Close" button. Read-only; no Edit button
  inside (user must close and use the row menu again); no copy-to-clipboard; no audit trail/history.

### E. Feedback
- **Toasts** (response-dialog service): success (green) and error; position default; bulk results 8 s centred
  bottom.
- **Error dialog:** "Error" title + message + "Close". HTTP errors show the server `message`; network/upstream errors
  can show raw HTML (observed).
- **Confirm dialog (`app-confirm-dialog`):** title with optional coloured icon, message paragraph (multi-line),
  buttons "‹cancelText›" (stroked) and "‹confirmText›" (flat, colour `warn` or `primary`); `disableClose` for the
  partner EHR dialogs. `confirmDelete(name, message)` and `confirmAndExecute({… executeFn, successMessage,
  errorMessage, onSuccess})` variants exist.
- No delete action exists on any admin list (the `delete` case in each table's action switch is empty and no menu
  item emits it) — hubs, clinics, staff, departments, states, cities, devices, consultants **cannot be deleted from
  the UI**; staff can only be deactivated.

### F. Shared form controls *(from code)*
| Control | Behaviour | Validation messages |
|---|---|---|
| `cc-input` (text field with `field` type) | Outlined field; the placeholder doubles as the floating label; **blocks keystrokes that would make the value invalid** (except length-min) — i.e. a soft input mask; `field` sets validators: NAME `^[a-zA-Z\s]+$` max 60; PHONE digits max 11; EMAIL Angular email + `^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$`; ZIP digits, exactly 5; DEA alphanumeric max 20; NPI digits max 10; PASSWORD min 8 + upper+lower+digit+special `[@$!%*?&]`; POLICY/GROUP_NUMBER digits max 10; ADDRESS max 150; LICENSE_NUMBER max 25; any other `field` value → only "required". **Replaces** validators declared on the form control. | "‹placeholder› is required." · "Please enter a valid email address." · "Please enter only letters and spaces." · "Please enter a valid phone number." · "Please enter a valid ZIP code (e.g., 12345 or 12345-6789)." (pattern) / "Please enter a valid 5-digit ZIP code." (length) · "Please enter a valid DEA number (2 letters followed by 7 numbers)." · "Please enter a valid 10-digit NPI number." · "Please enter a valid license number." · "Password must be at least 8 characters and include uppercase, lowercase, number, and special character." / "Password must be at least 8 characters long." · "‹placeholder› is too short." |
| `phone-number` input | Country-code select with flag (+1 US default, +92 PK, +971 AE, +44 GB, +91 IN) + masked number input (US `(###) ###-####`, PK `###-#######`, AE `#### #####`, GB `#### ######`, IN `##########`); leading 0 stripped; paste parses country code; value stored as digits with country code (e.g. `1` + 10 digits) | "Mobile number is required" · "Mobile number is incorrect" (length ≠ country length) · "Mobile no. already registered!" (when server flags) |
| `api-select-v2` (server combobox) | Searchable select loading `GET <url>?page&per_page=30[&searchString][&filters][extraParams]` (debounce 250 ms, infinite "load more"), single or multi (chips with "Remove ‹x›", "Clear selection"), resolves current ids via `filters={"ids":[…]}`; `idKey`/`labelKey` configurable; can be given static `options` instead of a URL | states: "Loading options", "Loading more options...", "No options found", "Options could not be loaded" |
| `enum-select` | Static option list select (value/label) | required message from the host form |
| Material datepicker | Text input + calendar toggle, optional date filter (e.g. no future dates) | per form |
| `mat-checkbox` | Plain checkboxes | — |

## Hubs list

- **Route / entry:** `/dashboard/hubs` (`HubTableComponent`). Side rail › More › ADMINISTRATION › **Hubs** (icon
  `hub`).
- **Roles:** SA only (`VIEW_HUBS`). RC → redirected to Encounters; MA/HP → redirected to Services.
- **Purpose:** maintain the top level of the organisation tree (regional hubs, each bound to a US state and run by
  an admin employee) and see how many clinics each holds.
- **Layout:** worklist shell (pattern A): title "Hubs", subtitle "Manage organization hubs.", search "Search hubs",
  primary button "+ Create hub"; table card (pattern B).
- **Data shown:**

| Column | Source | Format | Sort |
|---|---|---|---|
| NAME | `name` | text | yes (`sort=name`) |
| STATE | `state.name` | text | yes (`state.name`) |
| ADMIN | `admin.user.fullName` | person name, blank if none | yes |
| REGISTERED ON | `createdAt` | `MM/DD/YYYY` | no |
| NO. OF CLINICS | `clinics.length` | integer, "0" if none | no |
| PHONE NO. | `phoneNumber` | digits without country code (e.g. 10 digits), "N/A" if missing | yes |

  Default order: server default (observed: newest first). Search matches the server's `searchString` (name, at
  least; the same parameter also matches ids — comboboxes resolve a selected id with `searchString=<uuid>`). 10 per
  page; observed footer "Showing 1–10 of 40 hubs".
- **Actions:**
  - "+ Create hub" → Hub form (create). *observed*
  - Row click (anywhere on the row; right-click does nothing) → context menu at the pointer: **View Details**
    (`visibility`) → Hub details dialog; **Edit** (`edit`) →
    Hub form (edit, pre-filled from the row — no re-fetch). *observed + code*
  - No delete, no deactivate, no bulk actions, no export.
- **States:** loading spinner; empty "No hub records found"; load error → fixed dialog "Error — Failed to load data
  — Close" (*observed during an upstream outage*).
- **API:** `GET /hub?page=&per_page=[&searchString=&sort=&order=&filters=]` → *(observed)* `{records:[{id, name,
  stateId, state{stateId,name}, phoneNumber, email, address(null), adminId, admin{user{fullName, email}},
  clinics[{name, phoneNumber, address}], createdAt}], meta{total, count, per_page, page, pages}}`; `GET /hub/{id}`
  when a form is opened by id.
- **Rules:** a hub has exactly one state and one admin (an existing employee). Hub ↔ clinic is 1‥n; the hub's state
  restricts the cities offered in the clinic form.
- **UX notes:** the only way to reach details/edit is a hidden row-click menu; admin column shows a person, not a
  role badge; no filter by state; phone shown without formatting (`5555551234`) while forms show masks.
- **Kit mapping:** page frame → `NEW: worklistShell` (hero + toolbar + card); search → `filters` (search slot);
  table → `dataTable` (server paging, sortable headers, row menu); row menu → `menu`; "Create hub" → `button`.

### Hub form (create / edit) — `app-hub-form` › `app-hub-form-interface`
- **Route / entry:** Hubs › "+ Create hub" (title **"Create New Hub"**, primary **"Create"**) or row menu › Edit
  (title **"Edit Hub"**, primary **"Update"**). Centred modal (pattern C).
- **Roles:** SA.
- **Purpose:** create/rename a hub, set its state, contact phone/e-mail and admin.
- **Layout:** two-column rows: [Name *][State *] / [Phone Number *][Email *]; section heading "Add Admin" with a
  round "+" mini-button (tooltip "Create New User"); label "Select Admin *" with a refresh icon button (tooltip
  "Refresh Admin List") above the admin combobox; once an admin is chosen an **admin preview** block appears (First
  Name *, Last Name *, Email*, Phone Number * — all disabled, pre-filled from the chosen employee) and a blue info
  card **"Note — An invitation email will be sent to the admin with instructions to set up their account."**
- **Fields:**

| Label | Control | Req | Validation + message | Options / source | Default | Notes |
|---|---|---|---|---|---|---|
| Name * | `cc-input` NAME, placeholder "Hub ABC" | yes | letters and spaces only, max 60 → "Please enter only letters and spaces."; "Hub ABC is required." | — | "" | typing digits/punctuation is blocked |
| State * | `api-select-v2` single, placeholder "Select State" | yes | required | `GET /public/lookups/states` (id `stateId`, label `name`) | none | |
| Phone Number * | `phone-number` input | yes | "Mobile number is required" / "Mobile number is incorrect" | country codes +1/+92/+971/+44/+91 | +1 | stored with country code |
| Email * | `cc-input` EMAIL, placeholder "Enter your email" | yes (UI) | "Please enter a valid email address." | — | "" | payload sends `null` when empty |
| Select Admin * | `api-select-v2` single, placeholder "Select Admin" | yes | required | `GET /employee` (id `employeeId`, label `user.fullName`) — **all employees, no role filter** | none | refresh button re-fetches |
| First Name / Last Name / Email / Phone Number (preview) | disabled inputs | – | – | from selected employee's user | – | display only, not sent |

  `address` exists in the form model but is **not rendered**, so a hub address can't be entered here (the details
  dialog still shows it when present).
- **Actions:** "+" → *Create New User* dialog (below); on success the admin list refreshes (the new user is not
  auto-selected). Refresh icon → reload admin options. "Cancel"/"×"/backdrop → close without saving. "Create" /
  "Update" (disabled while invalid) → *(from code)* `POST /hub` / `PATCH /hub/{id}` with `{name, stateId,
  phoneNumber, email|null, adminId}` → toast "Hub created successfully" / "Hub updated successfully" → list reloads.
  Invalid submit path shows error message "Please fill all required fields.".
- **States:** loading spinner when opened by id (`GET /hub/{id}`); on load failure error dialog + auto-close.
  *Observed (create, all fields touched):* "Hub ABC is required.", "Mobile number is required", "Enter your email is
  required."; the State and Admin comboboxes show **no** message (only a red outline). *Observed (edit):* the admin
  preview block does **not** appear — the form looks up the admin in an un-paged `GET /employee` (first page only), so
  admins beyond the first page never get a preview *(inferred from code + observation)*.
- **Rules:** admin must be an existing employee — creating a brand-new admin requires the nested Create-New-User
  dialog first. The "invitation email" note implies the server e-mails the admin on create *(inferred)*.
- **UX notes:** the admin picker lists every employee (no role/clinic filter, label = name only — duplicates
  indistinguishable); preview fields look editable-but-disabled and carry "*"; no hub code/short name; no
  address/timezone at hub level; the refresh button exists only because the nested dialog doesn't update the picker.
- **Kit mapping:** modal form → `dialog` (size md) + `field` (text, phone, email) + `combobox` (state, admin);
  admin preview → `NEW: entityPreviewCard` (read-only summary of the picked record); info note → `banner` (info).

### Create New User dialog — `app-create-user-dialog` (opened from Hub form and Clinic form)
- **Route / entry:** "+" mini-button (tooltip "Create New User") beside "Add Admin" in the Hub and Clinic forms.
  Opens **on top of** the form modal; 800 px wide, **`disableClose`** (Escape/backdrop do nothing — only "×" or
  "Cancel").
- **Roles:** requires `VIEW_HUBS` or `VIEW_CLINICS` and not read-only; otherwise error "You do not have permission to
  create users".
- **Purpose:** create a login user + employee record (with roles and clinics) in one go so it can be chosen as admin.
- **Fields:**

| Section | Label | Control | Req | Validation / message | Options |
|---|---|---|---|---|---|
| Basic Information | First Name * | text (`cc-input`, placeholder "Enter first name") | yes | "Enter first name is required." | — |
| | Last Name * | text ("Enter last name") | yes | "Enter last name is required." | — |
| | Email * | e-mail ("user@example.com") | yes | "Email is required" · "Please enter a valid email" | — |
| | Password * | password ("Enter password") | yes | "Password is required" · "Password must be at least 8 characters" (min 8 only) | — |
| | Phone Number * | `phone-number` input | yes | phone messages | — |
| | Date of Birth * | datepicker ("Select date") | yes | "Date of birth is required" (future dates allowed) | — |
| | Gender * | select ("Select gender") | yes | "Gender is required" | Male, Female, Other, Unknown, Prefer not to say |
| Role Assignment | Select Roles * | multi `api-select-v2` (`/role`) | yes | — | role names (see Staff › Role) |
| | Select Clinics * | multi `api-select-v2` (`/clinic`) | yes | — | clinic names |
| Emergency Contact (Optional) | Contact Name | text | no | — | — |
| | Contact Phone | phone | no | — | — |
| | Relationship | select ("Select relationship") | no | — | Spouse, Parent, Child, Sibling, Friend, Other |
| Address Information (Optional) | Address | textarea 2 rows ("Street address") | no | — | — |
| | City | single `api-select-v2` (`/public/lookups/cities`, all states) | no | — | — |
| | ZIP Code | text ("ZIP code") | no | none | — |

- **Observed (all fields touched, bad e-mail, 3-char password):** "Enter first name is required.", "Enter last name is
  required.", "Please enter a valid email", "Password must be at least 8 characters", "Mobile number is required",
  "Date of birth is required", "Gender is required"; "Create User" stays disabled. The Roles combobox lists 19 roles
  (raw codes) and briefly showed a second "Loading options" panel overlapping the open list (rendering glitch).
- **Actions:** "Cancel" / "×" → close (returns nothing). **"Create User"** (disabled while invalid) → *(from code)*
  1) `POST /users/credential-check {credentialsType:"EMAIL", credential}` and `{credentialsType:"PHONENUMBER", …}`
  in parallel — if taken: error toast "This email is already in use by another user." / "This phone number is already
  in use by another user." and stay open; 2) `POST /users` (all fields, `dateOfBirthInt` YYYYMMDD, `cityId`);
  3) `POST /employee {userId, clinicIds, roleIds}`; success toast **"User created successfully and added to admin
  list!"**, dialog closes; failure → error dialog with server message or "Failed to create user. Please try again.".
- **Rules:** two non-atomic writes (user then employee) — a failure in step 3 leaves an orphan user *(inferred)*.
  Password policy here (min 8) is weaker than the staff form's PASSWORD rule (upper/lower/digit/special).
- **UX notes:** asks for gender/DOB/emergency contact for an admin account (patient-style fields); no state picker
  so City lists every city nationally; no "send invite instead of password" option; new user isn't auto-selected in
  the parent picker.
- **Kit mapping:** `dialog` (lg, non-dismissable) + `field` + `combobox` (multi with chips) + `datePicker`
  (`field` date); sections → `NEW: formSection` (heading + optional "(Optional)" tag).

### Hub details dialog — `app-hub-details-dialog`
- **Entry:** Hubs row menu › View Details. 800 px dialog (pattern D). Title icon `business`, **"Hub Details"**.
- **Content:** header = hub name (h3) + state (place icon); right badge "N Clinic"/"N Clinics" (store icon).
  Sections: **Contact Information** — Phone Number (without country code), Email (if any), Address (if any, full
  width); **Administration** — Administrator (name or "Not assigned"), Admin Email (if any); **System Information** —
  Registered On (`MM/dd/yyyy, h:mm a`); **Associated Clinics** (only if any) — one grey card per clinic with name,
  phone and address. Footer "Close".
- **UX notes:** shows nothing the list doesn't except e-mail/address/clinic names; clinic cards aren't links.
- **Kit mapping:** `dialog` + `NEW: detailSheet` (sectioned label/value grid) + `badge` + `card` list.

## Clinics list

- **Route / entry:** `/dashboard/clinics` (`ClinicTableComponent`). Side rail › More › ADMINISTRATION › **Clinics**
  (icon `local_hospital`).
- **Roles:** SA only (`VIEW_CLINICS`; `CLINIC_ACCESS_ALL_CLINICS` governs the clinic switcher, not this page). RC/MA/HP
  redirected.
- **Purpose:** register practice locations under hubs and maintain their contact, billing, integration and admin
  settings.
- **Layout:** worklist shell: title "Clinics", subtitle **"Manage clinics in the selected hub."** (misleading: the list
  is not filtered by hub or by the selected clinic — it lists every clinic), search "Search clinics", primary
  "+ Add clinic"; wide 10-column table (horizontal scroll on narrow screens).
- **Data shown:**

| Column | Source | Format | Sort |
|---|---|---|---|
| ID | `id` | first 8 chars of the UUID | yes |
| NAME | `name` | text | yes |
| ASSIGNED ADMIN | `admin.user.fullName` | name or "N/A" | yes |
| BILLING PROVIDER | `billingProvider.user.fullName` | name or "N/A" | yes |
| SUPERVISING PROVIDER | `supervisingProvider.user.fullName` | name or "N/A" | yes |
| HUB | `hub.name` | text or "N/A" | no |
| PHONE NO. | `phoneNumber` | digits without country code or "N/A" | yes |
| NO. OF PATIENTS | `_count.patients` | integer | no |
| NO. OF EMPLOYEES | `_count.employeesToClinic` | integer | no |
| LOCATION | `address` | street address text | yes |

- **Actions:** "+ Add clinic" → Clinic form (create). Row click → menu **View Details** / **Edit**. No
  delete/deactivate/archive, no export, no "switch to this clinic".
- **States:** spinner; empty "No clinic records found"; load error → HTTP error dialog.
- **API:** `GET /clinic?page=&per_page=[&searchString&sort&order&filters]` → `{records:[{id, name, hubId,
  hub{id,name,stateId,state{name}}, phoneNumber, faxNumber, email, inboundFaxEmail, address, cityId, city{name},
  zipCode, timezone, adminId, admin{user{…}}, billingProviderId, billingProvider{user{fullName}, ezClaimPhysicians[]},
  supervisingProviderId, supervisingProvider{…}, ezClaimFacilityPhysicianId, locationId, scriptSurePracticeId,
  labcorpAccountNumber, questAccountNumber, googleReviewUrl, partnerEhrProgram, _count{patients, employeesToClinic},
  createdAt}], meta{total}}` *(keys from the form mapper + table)*. The same endpoint (page 1, `per_page=1000`)
  feeds the clinic pickers elsewhere (insurance assignment, staff clinics, payment devices).
- **UX notes:** ID column wastes space and is a truncated UUID; numbers (patients/employees) are not links; no
  status (active/inactive) for clinics; no timezone column although timezone drives scheduling.
- **Observed:** "Showing 1–10 of 57 clinics".
- **Kit mapping:** `NEW: worklistShell` + `dataTable` (+ sticky first column advisable) + `menu`.

### Clinic form (create / edit) — `app-clinic-form` › `app-clinic-form-interface`
- **Entry:** "+ Add clinic" (title **"Create New Clinic"**, primary **"Create"**) or row menu › Edit (title **"Edit
  Clinic"**, primary **"Update"**). Centred modal, 1 long scrolling column of 2-up rows.
- **Roles:** SA.
- **Header extra (edit only):** **partner EHR sync status chip** (see below) left of the "×" — observed as a pale-amber
  pill "partner EHR / Not linked" with an amber dot, an info (ⓘ) button and a sync (⟳) button.
- **Observed edit state:** Select Hub, Clinic Name, Address, City and ZIP Code render greyed (disabled); Timezone may be
  empty ("Select Timezone") on existing clinics; amber ⚠ icons sit next to "Select Billing Provider" / "Select
  Supervising Provider" when the chosen employees lack a billing-system physician link; the EzClaim facility shows
  "‹facility name› (Facility)" with a clear ×. Values load lazily: each combobox resolves its id with its own request
  (`/hub?…&searchString=<id>`, `/employee?…&searchString=<id>&filters=…`, `/public/lookups/cities?stateId=…`), plus
  `GET /partner-ehr/sync-status/clinic/{id}` and `GET /ezclaim/getEzClaimPhysician` (≈15 rows, types e.g. Billing,
  Facility).
- **Fields (top → bottom):**

| Label | Control | Req | Validation / message | Source / options | Edit mode |
|---|---|---|---|---|---|
| Select Hub * | `api-select-v2` single, "Select Hub" | yes | required | `GET /hub` (id, name) | **disabled** |
| Clinic Name * | `cc-input` NAME, "Enter clinic name" | yes | letters + spaces only, max 60 ("Please enter only letters and spaces.") | — | **disabled** |
| Phone Number * | `phone-number` input | yes | phone messages | | editable |
| Address * | `cc-input` ADDRESS, "Address" | yes | max 150 (form model says 190; the input's rule wins) | | **disabled** |
| Fax Number | `phone-number` input | no | "Mobile number is incorrect" if wrong length | | editable |
| Email | `cc-input` EMAIL, "contact@clinic.example.com" | no | e-mail format | | editable |
| Incoming fax email | `cc-input` EMAIL, "email@example.com" | no | e-mail format | address that receives inbound faxes *(inferred)* | editable |
| City * | `api-select-v2` single, "Select City" | yes | required | `GET /public/lookups/cities?stateId=<selected hub's state>`; disabled until a hub is chosen; choosing another hub clears the city | **disabled** |
| ZIP Code * | `cc-input` ZIP, "ZIP Code" | yes | exactly 5 digits | | **disabled** |
| Timezone | `enum-select`, "Select Timezone" | no (!) | — | every IANA zone the browser knows, labelled "(GMT±h[:mm]) Area/City", sorted by offset then name (~400 options) | editable |
| partner EHR Program (optional) | 2 checkboxes **RPM**, **CCM** | no | — | hint: "If none selected, this clinic will not be created/synced as a practice in partner EHR." | editable |
| Payment Location ID | text, "Enter payment device location ID (optional)" | no | none | card-terminal location id | editable |
| ScriptSure Practice ID | text, "Enter ScriptSure practice ID (optional)" | no | none | e-prescribing practice | editable |
| Labcorp Account Number | text, "Enter Labcorp account number (optional)" | no | none | lab orders | editable |
| Quest Account Number | text, "Enter Quest account number (optional)" | no | none | lab orders | editable |
| Google Review Link | text, "Enter Google review link (optional)" | no | none (no URL check) | patient review requests *(inferred)* | editable |
| **Billing Provider** — Select Billing Provider | `api-select-v2` single | no | ⚠ icon, tooltip "Selected provider has no EzClaim Physician Id set" when the chosen employee has no billing-system physician link | `GET /employee?filters={"clinicId":null}` (all employees, label = name) | editable |
| **Supervising Provider** — Select Supervising Provider | `api-select-v2` single | no | ⚠ tooltip "Selected provider has no EzClaim Physician configured" | `GET /employee?filters={"clinicId":null,"roles":["SUPERVISING_PROVIDER"]}` | editable |
| **EzClaim Facility** — Select EzClaim Facility | `mat-select`, "Select facility provider" | no | — | `GET /ezclaim/getEzClaimPhysician` filtered to `PhyType = facility`, label "‹PhyName› (‹PhyType›)", sorted; "Loading ..." while loading; "No data available"; "×" clears | editable |
| **Add Admin** "+" / Select Admin * | `api-select-v2` single + refresh button | yes | required | `GET /employee?filters={"clinicId":null}` | editable |
| Admin preview (First/Last Name, Email, Phone) + invitation note | disabled inputs + info card | – | – | from chosen employee | – |

- **Actions:**
  - **Create/Update** (disabled while invalid) → if neither RPM nor CCM is ticked, a **confirm dialog** appears first:
    title **"partner EHR program not selected"**, warning icon, message "No partner EHR program (RPM/CCM) is selected for this
    clinic. / This clinic will NOT be created/synced as a practice in partner EHR. / Do you want to continue saving this
    clinic in ‹the reference app›?", buttons **"Cancel"** / **"Continue"** (non-dismissable). Then *(from code)*
    `POST /clinic` or `PATCH /clinic/{id}` with `{hubId, name, phoneNumber, faxNumber|null, email|null,
    inboundFaxEmail|null, address, cityId, zipCode, adminId, billingProviderId, supervisingProviderId, timezone,
    ezClaimFacilityPhysicianId|null, locationId|null, scriptSurePracticeId|null, labcorpAccountNumber|null,
    questAccountNumber|null, googleReviewUrl|null, partnerEhrProgram: "RPM"|"CCM"|"RPM_CCM"|null}` (strings trimmed,
    empty → null) → toast "Clinic created successfully" / "Clinic updated successfully"; error → error dialog with
    server message or "An error occurred while saving." **and the form is reset** (all input lost).
  - "+" (Create New User) and refresh admin list — as in the Hub form.
  - Cancel / × / backdrop → discard.
- **States:** no spinner during save (loading flag never set on the save path) → double-click risk; EzClaim facility
  select disabled while its list loads. *Observed (create, all fields touched):* "Enter clinic name is required.",
  "Mobile number is required", "Address is required.", "ZIP Code is required." — Select Hub, City and Select Admin show
  only a red outline, no text; City stays disabled until a hub is picked, with no hint why.
- **Rules:** clinic belongs to one hub; city must be in the hub's state; name/address/city/ZIP/hub are immutable after
  creation (UI-enforced); billing and supervising provider are employees with an optional billing-system link;
  supervising provider must hold role `SUPERVISING_PROVIDER` (filter); partner EHR program drives whether the clinic is
  created as a remote-monitoring "practice" in the external registry.
- **UX notes:** 20+ fields in one undifferentiated scroll; integration ids mixed with contact data; timezone optional
  although scheduling depends on it; immutable name/address with no explanation (disabled grey fields); provider
  pickers show names only; free-text URL/ids without validation; billing warnings are icon-only tooltips.
- **Kit mapping:** `dialog` (lg) or better a full-page/side `NEW: sideSheetForm` with `tabs`/sections (Profile,
  Contact & Address, Scheduling, Billing, Integrations, Admin); `field` (text/phone/email/url), `combobox`, `select`
  (timezone with search), `checkbox` group, `badge`/`tooltip` warnings → inline `banner` (warning).

### partner EHR sync status chip (clinic & employee edit header) — `app-partner-ehr-sync-panel`
- **Entry:** shown in the header of the Clinic edit form (`entityType=clinic`) and the Employee edit form
  (`entityType=employee`); also used on patients (other group).
- **Content:** a pill with a coloured dot + "partner EHR" + short state — **"Checking…"** (loading), **"Unavailable"**
  (error/unknown), **"Synced"** (linked), **"Not linked"** (unlinked); an info icon button (tooltip "partner EHR sync
  details") opening a menu: dot + long label ("Checking partner EHR sync status" / "partner EHR status unavailable" / "Linked to
  partner EHR" / "Not linked to partner EHR"), "Registry ID ‹code›" when linked, a server message, and **"Refresh status"**;
  when not linked a **sync** icon button (tooltip "Sync with partner EHR").
- **API:** `GET /partner-ehr/sync-status/{clinic|employee}/{id}` → `{linked, partnerEhrId, message}`; error toast "Failed to
  load partner EHR sync status."; *(from code)* `POST /partner-ehr/sync/{type}/{id}` → toast server message or "Synced with
  partner EHR successfully." / "partner EHR sync failed.".
- **Kit mapping:** `NEW: syncStatusChip` (integration link state + details popover + retry action) — reusable for any
  external system (billing, e-prescribing, labs).

### Clinic details dialog — `app-clinic-details-dialog`
- **Entry:** Clinics row menu › View Details. Title icon `local_hospital`, **"Clinic Details"**.
- **Content:** header = clinic name + hub name (business icon); right: badges "N Patient(s)" (people) and "N
  Employee(s)" (badge). Sections: **Contact Information** — Phone Number, Fax Number (if), Address, Zip Code (if),
  City (if); **Administration** — Administrator ("Not assigned" if none), Admin Email (if); **Hub Information** (if
  hub) — Hub Name, Hub State (if); **System Information** — Clinic ID (full UUID, monospace), Registered On
  (`MM/dd/yyyy, h:mm a`). "Close".
- **Missing:** timezone, e-mails, billing/supervising provider, billing facility, lab accounts, e-prescribing id,
  payment location, review link, partner EHR program and sync state — only visible by opening Edit.
- **Kit mapping:** `dialog` + `NEW: detailSheet`.

### Clinic Holidays (related; Settings tab) — `app-clinic-holidays` *(from code)*
- **Entry:** Settings (profile menu) › tab **"Clinic Holidays"** — only for the Super Admin role. Not linked from the
  Clinics page.
- **Layout:** header "Clinic Holidays" + primary add button; filter row with a **clinic select** (first option "All"
  value ""); paged table (Clinic, Date, Type "Full Day"/"Partial Day", Time "h:mm AM – h:mm PM" for partial, Holiday
  name, Repeat Yearly) with row menu (Edit, **"Delete Holiday"**); empty "No holidays found"; beside it a **month
  preview calendar** ("‹ MMMM y ›") marking holidays per day ("Clinic Closed" for full days, time range for partial).
- **Form (`app-clinic-holidays-form`, "Create Holiday"/"Edit Holiday"):** Clinic * (select from `/clinic`), Holiday
  Name * ("e.g. Independence Day"), Date * (datepicker, min = today in clinic timezone; "Date is required."),
  Holiday Type * (Full Day | Partial Day; default Full Day), Start time / End time (time pickers, Partial Day only,
  bounded by the clinic's hours shown as a hint), Repeat Yearly (checkbox), Notes ("Add notes (optional)").
  Validation messages: "Holiday date cannot be in the past.", "Full Day is not available for today after the clinic
  day has started. Use Partial Day for remaining hours." / "The clinic day has already started — use Partial Day for
  the remaining hours.", "Partial Day requires an end time after the start time.", "Start time cannot be in the
  past."; overlap check against existing holidays (conflicts listed).
- **API:** `GET /clinic-holidays[?…]`, `GET /clinic-holidays/paginated?…`, `GET /clinic-holidays/{id}`,
  `POST /clinic-holidays`, `PATCH /clinic-holidays/{id}`, `DELETE /clinic-holidays/{id}`; public
  `GET /public/clinics/{clinicId}/holidays` (used by booking).
- **Kit mapping:** `dataTable` + `calendar` (month, read-only markers) + `dialog` form with `timePicker`.

## Insurances list (payer master, synced from billing system)

- **Route / entry:** `/dashboard/insurances` (`InsuranceCompanyTableComponent`). More › ADMINISTRATION ›
  **Insurances** (icon `shield`).
- **Roles:** SA (bypass), RC and MA (`VIEW_INSURANCES`) — identical UI for all three, including the Sync button and
  Edit; HP redirected.
- **Purpose:** show the insurance companies (payers) imported from the billing system (EZClaim) with their payer ids
  and status, trigger a re-sync, and restrict which clinics may use a payer.
- **Layout:** worklist shell: title "Insurances", subtitle **"Synced from EZClaims. Admins can assign clinics and set
  TriZetto Payer ID."**; toolbar = search "Search insurance companies" + muted text **"Last synced ‹MM/DD/YYYY, h:mm
  AM›"** (latest `ezClaimLastSyncedAt` among the rows on the current page, in the selected clinic's timezone) +
  ghost button **"⟳ Sync from EZClaim"** (spinner while syncing). No create button (payers can't be added by hand).
- **Data shown:**

| Column | Source | Format | Sort |
|---|---|---|---|
| INSURANCE NAME | `payName` | text | yes |
| PAYER ID | `payId` | integer (billing-system key) | yes (numeric) |
| EXTERNAL PAYER ID | `payExternalID` | code like `60054` / `128VA`, "—" if none | yes |
| ELIGIBILITY PAYER ID | `payEligibilityPayerID` | code, "—" | yes |
| TYPE | `payClassification` | e.g. Commercial, Government, "—" | yes |
| PHONE | `payPhoneNo` | formatted phone or "—" | no |
| ADDRESS | `payAddr1, payCity, payState, payZip` joined by ", " (fallback `payCityStateZipCC`) | multi-line text | no |
| STATUS | derived | **"Missing from EZClaim"** if `ezClaimAbsentAt` set, else **"Inactive"** if `payInactive`, else **"Active"** — plain text, no colour | no |
| ABSENT AT | `ezClaimAbsentAt` | date-time or "—" | yes |
| ASSIGNED CLINIC(S) | `clinics[].clinic.name` | comma list; **"All clinics"** when none assigned | no |

  Rows whose payer is missing from the billing system get a dimmed "absent-row" style. Observed: "Showing 1–10 of 19
  insurances"; most rows "Active", some "Inactive"; addresses wrap to 3 lines making rows tall; the sample payers
  carried no phone ("—") and several had no eligibility id.
- **Actions:**
  - **Sync from EZClaim** → *(from code)* `POST /ezclaim/insurance-companies/sync {}` → toast server message or
    "Insurance companies synced successfully" → reload. No confirmation, no progress detail, no result summary
    (added/updated/missing counts). *(blocked by the look-only guard; not clicked)*
  - Row click → menu with a single item **Edit** (disabled for rows "Missing from EZClaim"; the click handler also
    ignores them).
  - No create, no delete, no view-details dialog.
- **States:** spinner; empty "No insurance companies found"; error dialog. The table's own refresh event is wired but
  hidden by the shell.
- **API:** `GET /ezclaim/insurance-companies?page=&per_page=[&searchString&sort&order]` (no `filters`) →
  `{records:[{id, payId, payName, payExternalID, payEligibilityPayerID, payClassification, payPhoneNo, payAddr1,
  payCity, payState, payZip, payCityStateZipCC, payInactive, ezClaimAbsentAt, ezClaimLastSyncedAt,
  clinics[{clinic{id,name}}], …}], meta{total}}`. Also `GET /ezclaim/loadPayers` is called app-wide on start.
- **Rules:** a payer with **no** clinic assignment is available to **all** clinics; assigning ≥1 clinic restricts it
  to those clinics. Payers are never deleted locally: when the billing system no longer returns one it is flagged
  `ezClaimAbsentAt` ("Missing from EZClaim") and becomes read-only.
- **UX notes:** subtitle promises "set TriZetto Payer ID" but no such field exists in the edit form (dead promise or
  removed feature); "Last synced" is derived from the visible page only; status is plain text; 10 wide columns; no
  filter by type/status/clinic; no indication of which payers are used by patients.
- **Kit mapping:** `NEW: worklistShell` + `dataTable` + `status` (Active/Inactive/Missing) + `NEW: syncStatusChip` /
  sync button with last-synced meta.

### Insurance edit (clinic assignment) — `app-insurance-company-form`
- **Entry:** Insurances row menu › Edit. Centred modal, title **"Edit Insurance"**, primary **"Update"**.
- **Content:** read-only summary block: **payer name** (bold), "Payer ID: ‹n›", "External Payer ID: ‹code|—›",
  "Eligibility Payer ID: ‹code|—›", "Address: ‹…›", "Status: ‹Active|Inactive|Missing from EZClaim›"; then field
  **"Assigned Clinics"** with hint **"Leave empty to make this insurance available to all clinics."** and a multi-select
  ("Select clinics") whose options come from `GET /clinic?page=1&per_page=1000` (label = clinic name; observed 57
  clinics). Selected clinics render as removable chips "‹clinic› ×" inside the field.
- **Actions:** "Cancel" / × / backdrop → close; "Update" (never disabled except while saving) → *(from code)*
  `PATCH /ezclaim/insurance-companies/{id} {clinicIds:[…]}` → toast "Insurance company updated successfully" → list
  reloads.
- **Kit mapping:** `dialog` (sm) + `NEW: entityPreviewCard` (read-only summary) + `combobox` (multi, chips) + hint text.

## Staff list (employees / users)

- **Route / entry:** `/dashboard/staff` (`EmployeeTableComponent`). More › ADMINISTRATION › **Staff** (icon `badge`).
- **Roles:** SA only (`VIEW_STAFF`). RC/MA/HP redirected. Extra columns/actions: **Status** column only for the Super
  Admin role; **Employee Type** column and *Mark as Test/Normal* only with `VIEW_TEST_USER`.
- **Purpose:** manage every staff login: identity, roles, clinic assignments, provider credentials (DEA, NPI,
  licenses), billing-system physician links, e-prescribing user, activation and test flag.
- **Layout:** worklist shell: title "Staff", subtitle "Manage clinic staff accounts and roles.", search "Search staff",
  primary "+ Add staff"; table.
- **Scope:** the list is re-queried whenever the **selected clinic changes** (top-left clinic switcher) and resets to
  page 1 *(from code)*. Observed: "Showing 1–10 of 141 staff" and every row on the page carries the selected clinic's
  badge → the server scopes staff to the selected clinic *(inferred)*.
- **Data shown:**

| Column | Source | Format | Sort / filter (declared) |
|---|---|---|---|
| FULL NAME | `user.fullName` | "N/A" if missing | no sort |
| ROLE | `user.roles[].role.name` | badge group, max 2 visible + "+N" ghost badge; role display names: Super Admin, Hub Admin, Clinic Admin, RN (= NURSE_RN), Healthcare Provider, LPN, Lab Tech, others title-cased (Receptionist, Provider, Note Closer, Billing Admin, Auditor …); badge variants (code): Super Admin/Admin `destructive`, Hub/Clinic Admin `secondary`, Healthcare Provider/Provider `success`, Consultant `warning`, RN/LPN `info`, Receptionist `outline`, Lab Technician `secondary`, unknown/custom `default` (rendered colours: see *Observed look*) | filterable (options = all role names except PATIENT from `GET /role?page=1&per_page=100`) — but filter UI hidden |
| PHONE NO. | `user.phoneNumber` | digits w/o country code, "N/A" | — |
| LAST LOGIN | `user.lastLogin` | `MM/DD/YYYY, h:mm AM` or **"Never logged in"** | sortable |
| LICENSE STATUS | `licenses[0].status` | badge: Active green, Expired red, Pending amber, Suspended amber, Revoked red, **No License** ghost (default when none); Verified green / Unverified red / Expired red via status map | — |
| CLINICS | `clinics[].clinic.name` | badge group, max 3 + "+N"; **"No clinics"** ghost badge when none | — |
| STATUS *(SA only)* | `user.isActive` | "Active" / "Inactive" (plain text) | sortable, filterable (Active, Inactive) |
| EMPLOYEE TYPE *(VIEW_TEST_USER)* | `user.isTestUser` | "Test" / "Regular" | sortable, filterable |

- **Observed look:** role badges are solid pills — Super Admin / Hub Admin / Clinic Admin purple, Healthcare Provider
  green, Note Closer / Supervising Provider / Auditor and custom roles (e.g. a test role) black; overflow "+1" as
  plain text; LICENSE STATUS "No License" black pill, "Expired" red pill; CLINICS grey outlined pill; STATUS and
  EMPLOYEE TYPE plain text ("Active"/"Inactive", "Regular"/"Test"); last login wraps to two lines. Custom role names
  in the data show that roles are runtime-configurable (Settings › Roles).
- **Row menu (observed + code):** **View Details** · **Edit** · *(VIEW_TEST_USER)* **Mark as Test** (icon `science`) or
  **Mark as Normal** (icon `person`) depending on the row · **Mark Inactive** (icon `person_off`) or **Mark Active**
  (icon `person`) depending on `user.isActive`. Observed for an active regular row: "View Details", "Edit", "Mark as
  Test", "Mark Inactive".
- **Actions → confirmations → effects** *(texts from code; confirms opened only, never confirmed)*:
  - Mark Inactive → confirm **"Mark Staff Inactive"**, icon `person_off` (warn), message `Are you sure you want to mark
    "‹full name›" as inactive?`, buttons **Cancel / Deactivate** *(observed — opened and cancelled;
    )* → `PATCH /users/{userId} {isActive:false}` → toast
    `Staff "‹name›" has been marked as inactive` → reload.
  - Mark Active → **"Mark Staff Active"**, `Are you sure you want to mark "‹name›" as active?`, **Cancel / Activate**
    (primary) → `PATCH /users/{userId} {isActive:true}` → `Staff "‹name›" has been marked as active`.
  - Mark as Test → **"Mark as Test Employee"**, `Are you sure you want to mark "‹name›" as a test employee? This action
    will mark the employee as a test record.`, **Cancel / Mark as Test** (warn) → `PATCH /employee/{employeeId}
    {isTestUser:true}` → "Employee converted to test successfully" / "Failed to convert employee to test".
  - Mark as Normal → **"Mark as Normal Employee"**, `… as a normal employee? This action will mark the employee as a
    regular record.`, **Cancel / Mark as Normal** → `{isTestUser:false}` → "Employee converted to normal successfully" /
    "Failed to convert employee to normal".
  - No delete, no password reset, no "resend invitation", no impersonation, no bulk actions, no export.
- **States:** spinner; empty "No staff records found"; error dialog.
- **API:** `GET /employee?page=&per_page=[&searchString&sort&order&filters]` → `{records:[{employeeId, userId,
  employeeNo, employeeType, staffType, dea, npi, specialty{id,name}, licenses[{licenseNumber, licenseType,
  issuingStateId, status, expiryDateInt}], clinics[{clinic{id,name,phoneNumber,address}}], ezClaimPhysicians[{id,…}],
  user{userId, fullName, firstName, lastName, email, phoneNumber, address, cityId, stateId, zip, dateOfBirthInt,
  birthDate, scriptSureUserEmail, isActive, isTestUser, lastLogin, roles[{roleId, role{name}}]}, createdAt}],
  meta{total}}`; `GET /role?page=1&per_page=100` (role names).
- **Rules:** a user can hold several roles and be assigned to several clinics; deactivation is on the **user**
  (login, `PATCH /users/{id}`), the test flag is written through the **employee** endpoint but read back as
  `user.isTestUser`; inactive users presumably can't sign in *(inferred)*.
- **UX notes:** name column not sortable; status is plain text (no badge) and only for Super Admin; declared filters
  are unusable (shell hides them) — no way to list "all inactive staff" or "all providers"; license status shows only
  the first license; no e-mail column (search may cover it).
- **Kit mapping:** `NEW: worklistShell` + `dataTable` + `badge` groups (`NEW: badgeGroup` with overflow "+N") +
  `status` + `menu` + `dialog` (confirm).

### Employee form (create / edit) — `app-employee-form` › `app-employee-form-interface`
- **Entry:** "+ Add staff" (title "Create Employee", primary "Create") or row menu › Edit (title "Edit Employee",
  primary "Update"; header shows the **partner EHR sync chip** for the employee).
- **Roles:** SA.
- **Layout:** 3-up rows: [First Name*][Last Name*][Email*] / [Date of Birth (DOB)*][Phone Number*] / [State*][City*][Zip
  Code*] / [Clinics *][Role*][EzClaim Providers (+⚠)] / [Address*][Password* (create only)] / [Staff Type][DEA
  Number][NPI Number] / [ScriptSure User Email] / **"License Details (Optional)"** section with "+ Add License" and
  repeatable license cards / info card "Note — An invitation email will be sent to the admin with instructions to set up
  their account." (same text as hubs, although this creates staff).
- **Fields:**

| Label | Control | Req | Validation + message | Options / source | Notes |
|---|---|---|---|---|---|
| First Name* | `cc-input` NAME "Enter First Name" | yes | letters+spaces, ≤60 | | changing it re-checks the billing-name match |
| Last Name* | `cc-input` NAME "Enter Last Name" | yes | idem | | |
| Email* | `cc-input` EMAIL "name@gmail.com" | yes | e-mail format; uniqueness checked on save | | |
| Date of Birth (DOB)* | datepicker "Select Date", future dates disabled in calendar | yes | "Date of Birth is required." · "Date of Birth cannot be in the future." · "Invalid date format." | | stored as `dateOfBirthInt` |
| Phone Number* | `phone-number` input | yes | phone messages; uniqueness checked on save | | |
| State* | `api-select-v2` "Select state" | yes | required | `/public/lookups/states` | |
| City* | `api-select-v2` "Select city" | yes | required | cities of the chosen state (disabled until a state is chosen) | |
| Zip Code* | `cc-input` ZIP "Enter zip code" | yes | 5 digits | | |
| Clinics * | multi `api-select-v2` "Select clinics" | yes | required | `GET /clinic` | → `clinicIds` |
| Role* | multi `api-select-v2` "Select Role" | yes | required | `GET /role?page=1&per_page=30` — observed 19 options shown as **raw codes**: SUPER_ADMIN, HUB_ADMIN, CLINIC_ADMIN, BILLING_ADMIN, AUDITOR, NOTE_CLOSER, RECEPTIONIST, NURSE_RN, HEALTHCARE_PROVIDER, SUPERVISING_PROVIDER, LAB_TECHNICIAN, RPM_AI_USER, INVENTORY_ADMIN, INVENTORY_MANAGER, TESTER, **PATIENT** (selectable for staff!) and several ad-hoc test roles | each role has `roleType` MEDICAL / NON_MEDICAL (looked up per id via `GET /role/{id}`) |
| EzClaim Providers | multi select "Select EzClaim provider(s)" | no | **only one provider per PhyType**: toast `A provider with type "‹type›" is already selected. Each type can only be linked once.` (last pick reverted); ⚠ icon tooltip `Selected EzClaim provider name (‹billing name›) does not match staff name (‹first last›)` | `GET /ezclaim/getEzClaimPhysician` minus facility types, label "‹PhyName› (‹PhyType›)" | **enabled only when a MEDICAL role is selected**; cleared + disabled otherwise |
| Address* | `cc-input` ADDRESS "Enter address" | yes | ≤150 | | |
| Password* (create only) | `cc-input` PASSWORD, type password | yes on create | ≥8 with upper, lower, digit, special `@$!%*?&` | | hidden on edit (no password change here) |
| Staff Type | `enum-select` "Select staff type" | no | — | PROVIDER_MD, PROVIDER_DO, PROVIDER_NP, PROVIDER_PA, NURSE_RN, RECEPTIONIST (raw codes as labels) | used by RPM to classify nurse vs provider |
| DEA Number | `cc-input` DEA "Enter DEA number" | no | alphanumeric ≤20 (message claims "2 letters followed by 7 numbers") | | |
| NPI Number | `cc-input` NPI "Enter NPI" | no | digits ≤10 (message claims 10-digit; no length-min or checksum) | | |
| ScriptSure User Email | `cc-input` "name@gmail.com" | no | effectively none (the custom field type drops the e-mail validator) | | e-prescribing account |
| License cards (0‥n) | per card: License Number ("Enter license number", ≤25), License Expiry Date (datepicker), License Type (NP, APRN, LPN, RN, GN, TNP, OTHER), License Issuing State (`/public/lookups/states`), License Status (Verified, Unverified, Expired); red "remove_circle" button per card | no | none (license validation is wired but always turned off) | | the form **starts with one empty card** (observed); if a MEDICAL role is picked and no card exists one is added; all cards are removed when the selection switches from medical to non-medical |

- **Observed validation (create, all fields touched):** "Enter First Name is required.", "Enter Last Name is required.",
  "name@gmail.com is required." (the e-mail placeholder leaks into the message), "Date of Birth is required.", "Mobile
  number is required", "Enter zip code is required.", "Enter address is required.", "Enter password is required."; State,
  City, Clinics and Role comboboxes show only red outlines.
- **Actions:**
  - **Create / Update** (enabled even when invalid): invalid → all fields touched + toast "Please fill all required
    fields."; valid → `POST /users/credential-check` for e-mail and phone (excluding this user on edit) → "This email
    is already in use by another user." / "This phone number is already in use by another user."; then *(from code)*
    `POST /employee/consultant-staff` (create) or `PATCH /employee/consultant-staff/{employeeId}` with `{email,
    firstName, lastName, phone, address, city, state, zip, clinicIds[], employeeType:"STAFF", staffType,
    employeeNo, deaNumber, npiNumber, dateOfBirthInt, password?, scriptSureUserEmail|null, ezClaimPhysicianIds[],
    roleIds[], licenseDetails[{licenseNumber, issuingState, expiryDateInt, licenseType, licenseStatus}]}` → toast
    "Employee created successfully" / "Employee updated successfully".
  - On create, server error code **`PARTNER_EHR_DUPLICATE_CREDENTIAL`** → confirm **"partner EHR duplicate credential"**
    (warning, non-dismissable): server message (default "This user's phone number or email already exists in partner EHR
    and the user cannot be created there with that credential.") + recommendation (default "Recommendation: Change the
    phone number/email and recreate the user in partner EHR. This will allow synchronization to work properly with partner EHR
    once the user is successfully created there.") + "Do you still want to create the user in ‹the reference app›
    (without creating in partner EHR)?" → **Close / Create in ‹app›** → re-POST with `skipPartnerEhrSync:true` → toast "Employee
    created in ‹app›. partner EHR creation was skipped due to duplicate credential."
  - Payload-build failure → "An error occurred while preparing the employee data.".
- **Observed (create):** e-mail "not-an-email" → "Please enter a valid email address."; when the API is down the
  comboboxes (states, clinics, roles, billing physicians) silently fail (`502`) and the form can't be completed.
- **Observed (edit):** the modal is wider than the others (~70 % of the viewport); the partner EHR chip shows "Not linked";
  multi-select values render as removable chips **under** the field (clinic names; role chips show raw codes such as
  `HUB_ADMIN` while the list shows "Hub Admin"); EzClaim Providers is greyed for non-medical roles; legacy records with
  no address/state/city/ZIP open with those required fields empty, so **any edit is blocked until the admin types an
  address** ("Please fill all required fields.").
- **Observed dynamic behaviour:** picking HEALTHCARE_PROVIDER triggers `GET /role/{id}` (→ `roleType: MEDICAL`) and
  enables "EzClaim Providers"; the combobox shows a live text "19 options loaded".
- **Rules:** MEDICAL role ⇒ billing-provider links enabled and a license card suggested; HEALTHCARE_PROVIDER role is
  detected as "doctor role" *(flag computed, no visible effect)*; one billing-system physician per physician type;
  password set by the admin at creation (despite the "invitation email" note).
- **UX notes:** very long form; licenses "(Optional)" even for clinicians; raw enum labels (PROVIDER_MD); no specialty
  field for staff (only consultants); can't change password or e-mail-invite from here; validation hints contradict
  validators (DEA, NPI, ZIP); the hub-admin "invitation" note is copy-pasted.
- **Kit mapping:** `NEW: sideSheetForm` with sections (Identity, Contact & address, Access: clinics + roles,
  Credentials: DEA/NPI/licenses, Integrations: billing physician links, e-prescribing); repeatable licenses →
  `NEW: repeaterField` (array of sub-forms with add/remove); multi pickers → `combobox` (multi); password → `field`
  (password with strength meter).

### Staff details dialog — `app-employee-details-dialog`
- **Entry:** Staff row menu › View Details. Title icon `badge`, **"Staff Details"**.
- **Content:** header = full name + **employee type badge** (STAFF grey "Staff", CONSULTANT amber, CONTRACTOR outline).
  Sections: **Personal Information** — Full Name, Email, Phone Number, Date of Birth (if `user.birthDate`);
  **Roles & Permissions** — "Assigned Roles" badge group (max 4 + "+N"); **Professional Information** — Employee
  Number (if), NPI (if), DEA (if), Specialty (if); **Clinics** — card per clinic (name, phone, address) or "No clinics
  assigned"; **Licenses** — card per license (number, status badge, "Expires: ‹MM/DD/YYYY›") or "No licenses on
  file"; **System Information** — Last Login (`MM/dd/yyyy, h:mm a` or "Never logged in"), Account Created. "Close".
- **Missing:** active/test status, staff type, billing-system links, e-prescribing e-mail, address, permissions
  (despite the "Roles & Permissions" heading).
- **Kit mapping:** `dialog` + `NEW: detailSheet` + `NEW: badgeGroup` + card list.

### Grantable staff (User Permissions picker) *(from code; Settings group owns the screen)*
- `GET /users/grantable-staff` (paged, `searchString`) feeds the staff picker of **Settings › User Permissions**
  ("Grant extra permissions to individual staff members on top of what their roles give. Permissions that come from a
  role are shown locked — change those in the Permission Matrix. Changes apply at the user's next sign-in.").
  Records: `{userId, fullName, email, roles[{roleId, name}]}`; label = full name, secondary = e-mail; **Super Admins
  are listed but disabled** with secondary text "Super Admin — holds every permission". Direct grants: `GET
  /users/direct-permissions`, save `PUT /users/{userId}/direct-permissions {permissionIds}`.
- **Kit mapping:** `combobox` (async, two-line options, disabled options with reason).

### Change Assignment dialog (RPM) — `app-change-assignment-dialog` *(from code; RPM group owns the screen)*
- Title "Change Assignment"; patient name + MRN line; "Status Dashboard" summary (Triage score, EWS, Escalation
  Level cells); **"Assign To"** segmented buttons **System · AI Agent · Nurse · Provider · Emergency** (+ "Assign to
  me" when the user's staff type maps to Nurse/Provider); for Nurse/Provider an optional staff picker ("Select Nurse
  (optional)" / "Select Provider (optional)") from `/employee` filtered by `staffType` in the nurse or provider staff
  types; "Comments (optional)" textarea (≤2000); Cancel / Save. Re-assigning to the same recipient asks **"Confirm
  Assignment Update"** ("This patient is already assigned to the selected recipient. Do you want to proceed with this
  assignment update? (This will record a new entry in the history, allowing you to update comments.)").
- **Relevance here:** shows that **Staff Type** (PROVIDER_MD/DO/NP/PA vs NURSE_RN) is a load-bearing attribute of
  employees (drives RPM routing), although it is optional and raw-labelled in the staff form.

## Consultants list

- **Route / entry:** `/dashboard/consultants` (`ConsultantTableComponent`). **No menu item** — URL only (the More menu
  lists `VIEW_CONSULTANTS` among its permissions but has no Consultants child).
- **Roles:** SA (`VIEW_CONSULTANTS`); others redirected.
- **Purpose:** manage external/consulting clinicians (employees of type CONSULTANT: GP "medical director" or
  Specialist) with specialty and licenses.
- **Layout (older pattern, no worklist shell):** a right-aligned flat primary button **"+ Create Consultant"** above the
  table; the table shows its **own chrome**: title **"Consultant Table"**, a search **icon** that expands into a search
  field (animated), record count "N records", refresh, and **column filter funnels** (ROLE). Footer as in pattern B.
- **Data shown:**

| Column | Source | Format | Sort / filter |
|---|---|---|---|
| FULL NAME | `user.fullName` | text | sortable |
| ROLE | `consultantRole` | badge: **GP** (green, aria "Medical Director Consultant") / **SPECIALIST** (blue) | sortable; **filter funnel** with options GP, Specialist |
| PHONE NO. | `user.phoneNumber` | raw | — |
| LAST LOGIN | `user.lastLogin` | date-time or "Never logged in" | sortable |
| LICENSE STATUS | `licenses[0].status` | badge (Verified green, Unverified red, Expired red, "No License" default) | — |

- **Observed:** no hero band — the page starts with a lighter-blue "+ Create Consultant" button top-right, then a card
  headed "Consultant Table" + magnifier icon, "4 records" at the right; ROLE header has a funnel icon; phone numbers show
  the raw stored value **with the country-code digit** (11 digits) unlike Staff; GP pills green, "No License" pills
  black; footer "Showing 1–4 of 4 records" (generic label, no entity name).
- **Row menu:** View Details · Edit (observed). No deactivate (unlike staff), no delete.
- **States:** spinner; empty "No employee records found" (wrong noun); error dialog.
- **API:** `GET /employee/consultant?page=&per_page=[&searchString&sort&order&filters]`; filter example
  `filters={"consultantRole.enum":["GP"]}`. Observed filter menu (funnel on ROLE): checkboxes **GP**, **Specialist**,
  buttons **Clear** / **Apply** (.
- **UX notes:** inconsistent with every other admin page (old chrome, title "Consultant Table", flat button); not
  discoverable (no menu entry); no specialty column although specialty is required.
- **Kit mapping:** same target as Staff (`NEW: worklistShell` + `dataTable` with `filters`) — in the new product
  consultants should be a filter/segment of Staff ("Employee type = Consultant").

### Consultant form (create / edit) — `app-consultant-form` › `app-consultant-form-interface`
- **Entry:** "+ Create Consultant" (title "Create  Consultant", primary "Create") or row menu › Edit ("Edit
  Consultant", "Update"). Footer: "Cancel" (red text) + "Create/Update" (spinner while saving).
- **Observed:** both create and edit start with one empty license card; Specialty options come from `GET
  /specialty?page=1&per_page=30` (30 specialties); create validation lists "Enter First Name is required.", "Enter Last
  Name is required.", "name@gmail.com is required.", "Mobile number is required", "Enter zip code is required.", "Enter
  address is required.", "Enter password is required." (role/specialty/state/city: outline only).
- **Fields:** [First Name*][Last Name*][Email*] / [Phone Number*][State*][City*] / [Consultant Role*][Specialty*][Zip
  Code*] / [Address*][Password* (create only)] / [DEA Number][NPI Number] / **"License Details (Optional)"** with "+ Add
  License" (text button, `add_circle`) and cards: License Expiry Date (datepicker), License Issuing State, License
  Number, License Status (Verified/Unverified/Expired), remove (`remove_circle`). Info card: "Note — An invitation
  email will be sent to the admin with instructions to set up their account."

| Label | Control | Req | Validation | Options |
|---|---|---|---|---|
| First / Last Name* | NAME | yes | letters+spaces ≤60 | |
| Email* | EMAIL ("name@gmail.com") | yes | format + uniqueness on save | |
| Phone Number* | phone | yes | phone + uniqueness | |
| State* / City* | `api-select-v2` | yes | required | states; cities of state |
| Consultant Role* | `enum-select` "Select consultant role" | yes | required | General Practitioner (GP), Specialist (SPECIALIST) |
| Specialty* | `api-select-v2` "Select Specialty" | yes | required | `GET /specialty` (id, name) |
| Zip Code* | ZIP | yes | 5 digits | |
| Address* | ADDRESS | yes | ≤150 | |
| Password* | PASSWORD (create only) | yes on create | strong-password rule | |
| DEA Number / NPI Number | DEA / NPI | no | as staff | |
| License cards | as staff minus License Type | no | none | Verified, Unverified, Expired |

  `dateOfBirth` and `employeeNo` exist in the model but are not rendered (payload sends them empty).
- **Actions:** invalid → toast "Please fill all required fields."; credential check as staff; *(from code)*
  `POST /employee/consultant-staff` / `PATCH /employee/consultant-staff/{employeeId}` with `{email, firstName, lastName,
  phone, address, password?, city, state, specialty, consultantRole, zip, employeeType:"CONSULTANT", employeeNo,
  deaNumber, npiNumber, dateOfBirth, licenseDetails[{licenseNumber, issuingState, expiryDateInt, licenseStatus}]}` →
  "Consultant created successfully" / "Consultant updated successfully".
- **Kit mapping:** as Employee form.

### Consultant details dialog — `app-consultant-details-dialog`
- Title icon `medical_services`, **"Consultant Details"**; header = name + consultant-role badge + **Active/Inactive
  badge** (green/red from `user.isActive`). Sections: **Personal Information** (Full Name, Email, Phone Number, Date
  of Birth if any); **Professional Information** (Employee Number, NPI Number, DEA Number, Specialty, Consultant Role —
  each if present); **Professional Licenses** (cards: number, status badge, "Expires: …"; or "No professional licenses
  on file"); **System Information** (Last Login or "Never logged in", Account Created). "Close".
- **Kit mapping:** `dialog` + `NEW: detailSheet`.

## Departments

- **Route / entry:** `/dashboard/departments` (`DeparmentTableComponent` [sic]). More › ADMINISTRATION ›
  **Departments** (icon `domain`).
- **Roles:** SA, RC, MA (`VIEW_DEPARTMENTS`) — same Add/Edit for all; HP redirected.
- **Purpose:** maintain the flat list of department names used across clinics.
- **Layout:** worklist shell: "Departments" / "Manage clinic departments." / search "Search departments" /
  "+ Add department"; one-column table.
- **Data shown:** DEPARTMENT NAME (`departmentName`, sortable). Empty "No deparment records found". Observed "Showing
  1–10 of 15 departments"; during an API outage the card shows no rows, "Showing 0 of 0 departments" (no empty-state text)
  and the raw-HTML 502 error dialog (observed during an API outage).
- **Row menu:** **Edit** only (no details, no delete).
- **Form** (`app-deparment-form`): title "Create  Deparment" / "Edit  Deparment" [sic, typo in UI]; single field
  **Department Name *** (`cc-input`, placeholder "Department Name", required → "Department Name is required.");
  footer "Cancel" (warn) + "Create"/"Update".
- **API:** `GET /deparment?page&per_page…` → `{records:[{deparmentId, departmentName, …}]}`; *(from code)* `POST
  /deparment {departmentName}`, `PATCH /deparment/{deparmentId} {departmentName}`; toasts "Deparment created
  successfully" / "Deparment updated successfully"; invalid → "Please fill all required fields."; save error resets the
  form.
- **Rules / UX notes:** not linked to clinics or staff anywhere in these screens (where departments are consumed isn't
  visible in this group); typo "Deparment" visible in titles, toasts and empty state; no uniqueness hint.
- **Kit mapping:** `NEW: worklistShell` + `dataTable` + `dialog` (sm) with one `field`.

## States

- **Route / entry:** `/dashboard/states` (`StateTableComponent`). More › ADMINISTRATION › **States** (icon `map`).
- **Roles:** SA, RC, MA (`VIEW_STATES`); HP redirected.
- **Purpose:** maintain the state list used by every address and license picker.
- **Layout:** "States" / "Manage states used across the app." / "Search states" / "+ Add state"; table column NAME
  (sortable). Empty "No state records found". Row menu: **Edit** only. Observed "Showing 1–10 of 62 states", default
  order alphabetical; the edit modal is a small card titled "Edit State" in plain black (other forms use large blue
  titles); validation "Name is required.".
- **Form** (`app-state-form`): "Create  State"/"Edit  State"; **Name *** (placeholder "Name", required). *(from code)*
  `POST /states {name}`, `PATCH /states/{stateId} {name}`; toasts "State created successfully" / "State updated
  successfully".
- **API:** `GET /states?page&per_page…` → `{records:[{stateId, name}]}`; pickers use the public lookup
  `GET /public/lookups/states` (id `stateId`, label `name`).
- **UX notes:** no abbreviation/code (e.g. "TX") or country; free-text names allow duplicates and junk (test data
  shows misspelt entries); no deactivate.
- **Kit mapping:** `dataTable` + `dialog` (sm).

## Cities

- **Route / entry:** `/dashboard/cities` (`CityTableComponent`); also Settings › **"Cities"** tab (same permission).
  More › ADMINISTRATION › **Cities** (icon `location_city`).
- **Roles:** SA, RC (`VIEW_CITIES`). MA is redirected even though its token carries `CITIES_CREATE_RECORD` /
  `CITIES_UPDATE_RECORD`; HP redirected.
- **Purpose:** maintain cities (each in one state) for address pickers.
- **Layout:** "Cities" / "Manage cities used across the app." / "Search cities" / "+ Add city"; table column **NAME
  only** (sortable) — the state is **not shown**, so same-named cities in different states are indistinguishable.
  Observed footer: "Showing 1–10 of 31,868 cities".
- **Row menu:** **Edit** only.
- **Form** (`app-city-form`): "Create  City"/"Edit  City"; **Name *** (text, "Name") and **State *** (single
  `api-select-v2`, "Select State", `/public/lookups/states`). *(from code)* `POST /cities {name, stateId}`,
  `PATCH /cities/{cityId} {name, stateId}`; toasts "City created successfully" / "City updated successfully".
- **API:** `GET /cities?page&per_page…` → `{records:[{cityId, name, stateId}]}` (observed — no state name in the list
  payload, hence no State column); pickers use `GET /public/lookups/cities[?stateId=]`. Create/edit validation: "Name
  is required." (State shows a red outline only).
- **UX notes:** 31k rows with only a name column; no state filter/column; no ZIP/county; duplicates likely.
- **Kit mapping:** `dataTable` (+ state column + state filter in the new product) + `dialog` (sm) + `combobox`.
  ;  shows the clinic-switcher dropdown (all clinics listed for the
  Super Admin).

## Payment devices

- **Route / entry:** `/dashboard/payment-devices` (`PaymentDeviceTableComponent`). More › ADMINISTRATION › **Payment
  devices** (icon `point_of_sale`).
- **Roles:** SA, RC, MA (`VIEW_PAYMENT_DEVICES`); HP redirected.
- **Purpose:** register card terminals per clinic so encounter payments can be pushed to a terminal.
- **Layout:** "Payment devices" / "Manage payment terminals for the clinic." / "Search devices" / "+ Add device";
  table with an **ACTIONS** column ("⋯" button per row) in addition to row-click.
- **Data shown:**

| Column | Source | Format | Sort / filter (declared) |
|---|---|---|---|
| CLINIC | `clinic.name` | text or "N/A" | sortable; filter options = names of the user's accessible clinics (hidden) |
| DEVICE ID | `deviceId` | terminal serial/identifier | sortable |
| DEVICE NAME | `deviceName` | text | sortable |
| PAYMENT METHOD | `paymentMethod.methodName` | text | sortable; filter options = payment method names (hidden) |
| ACTIONS | — | "⋯" opens row menu | — |

  Note: the sort event of this table is **not wired** (the template doesn't bind `sortChange`; only `tableEvent`
  sortChange is handled) — sorting works through the table event *(from code)*.
- **Row menu:** **Edit** only. No delete/disable — a lost or replaced terminal can't be retired from the UI.
- **Form** (`app-payment-device-form`): title "Add Payment Device" / "Edit Payment Device", primary "Add" / "Update".

| Label | Control | Req | Validation | Source |
|---|---|---|---|---|
| Clinic * | single `api-select-v2` "Select Clinic" | yes | required | `GET /clinic` |
| Device ID * | text "Enter device ID" | yes | required (trimmed) | — |
| Device Name * | text "Enter device name" | yes | required (trimmed) | — |
| Payment Method * | `app-terminal-method-select` ("Select Payment Method") | yes | required (no message, outline only) | `GET /payment-method?page=1` (cached) → `{paymentMethodId, methodName, requiresReference}`, **filtered to methods whose name contains "square" or "stripe"** — i.e. the terminal provider (Square / Stripe) |

  *(from code)* `POST /payment-device {clinicId, deviceId, deviceName, paymentMethodId}`, `PATCH
  /payment-device/{paymentDeviceId}`; toasts "Payment device created successfully" / "Payment device updated
  successfully"; invalid → toast "Please fill all required fields.".
- **API:** `GET /payment-device?page&per_page…` → `{records:[{paymentDeviceId, clinicId, clinic{name}, deviceId,
  deviceName, paymentMethodId, paymentMethod{methodName}}]}`.
- **Observed:** "Showing 1–9 of 9 devices"; row menu **Edit** only; create validation "Enter device ID is required.",
  "Enter device name is required." (Clinic / Payment Method: outline only); the Clinic picker pages 30 at a time
  (57 clinics → 2 pages).
- **Rules:** a device belongs to one clinic and one payment method (= terminal provider: Square or Stripe); the clinic form's "Payment Location ID" links the
  clinic to the processor's location *(inferred)*; terminal provider/model, status (online/offline) and last-used are
  not modelled.
- **UX notes:** no device health/pairing test; no uniqueness hint for Device ID; clinic filter options come from the
  user's accessible clinics while the list shows all devices.
- **Kit mapping:** `dataTable` (actions column) + `dialog` (sm) + `combobox` + `select`.

## ODH industry & occupation catalogs (lookup only)

- **Route / entry:** no screen. `/odh-catalog/industries` and `/odh-catalog/occupations` are **API endpoints**, not
  front-end routes (navigating to them redirects to the landing page — observed in the role inventories). They are
  consumed by the patient **Social History › Employment** row: columns **Occupation** ("Select occupation") and
  **Industry** ("Select industry") open a **lookup dialog** (`app-generic-search-select-dialog`): title "Select
  Occupation" / "Select Industry", search box "Search by occupation name or code" / "Search by industry name or code",
  current-item card, results table, loading / hint / empty states and an optional empty-state action; the picked
  catalog row is linked via `globalOccupationCatalogId` / `globalIndustryCatalogId` and its display text stored on
  the row; other Employment columns: Place ("Place of work"), Start / End dates (optional).
- **Roles:** whoever can edit Social History (PHR group).
- **Kit mapping:** `NEW: lookupDialog` (searchable catalog picker with code + name, linked/unlinked indicator) —
  reusable for any coded catalog (ICD, CPT, CVX, ODH).

## Generic components (shared with clinical modules)

### Generic record form — `app-generic-record-form` *(from code)*
- **Used by:** PHR master lists (problem list, past medical/surgical/social/family history, allergies, medications,
  vaccinations, screenings) and visit-note sections (subjective, objective, assessment, plan). Not used by the admin
  screens, but it is the reference app's only "editable grid" and the pattern the brief asks to generalise.
- **What it is:** a config-driven, **inline-editable record list** with three layouts (`layoutMode` table / cards /
  list), per-field **autosave** (each change is sent on blur; failed saves revert the row; 409 conflicts toast a
  conflict message), add-row (with "deferred" lookup-first add and incomplete-row auto-removal: "Row removed because
  required field "‹field›" was not completed."), soft delete + undo, individual delete with confirmation, **bulk
  delete mode** (select rows → "Are you sure you want to delete N selected item(s)?" → per-item results:
  "Successfully deleted N items.", "Bulk Delete Failed" or "Partial Delete Success" dialogs listing failures by
  reason), drag-to-reorder (`isOrderable`, order saved via `updateOrderNo`), drag-to-delete drop zone, header filters,
  row filter, favourites ("add from favorites"), custom header buttons and add-menu items, custom row actions, extended
  (second) rows, status badges, read-only and locked rows, inactive-row colouring, catalog-linked lookups with
  "Linked to catalog" / "Linked to retired catalog entry" indicators and safety tiers (CRITICAL / WARNING / NOTE),
  date precision (DAY_MONTH_YEAR, MONTH_YEAR, YEAR), "draft mode" with per-row include checkboxes.
- **Field types:** text, number, date, datetime, select, checkbox, autocomplete (diagnosis, lab test, medication,
  allergy, provider), length (value + unit), group, lookup-dialog.
- **Config keys (selection):** `title`, `titleIcon`, `showItemCount`, `columns[]` (key, label, type, required, width,
  options, showCondition), `idField`, `isOrderable`, `enableBulkDelete`, `enableSoftDelete`, `hideEditButton`,
  `hideIndividualDelete`, `blockAddCondition/Message`, `blockSaveCondition`, `customActions`, `customHeaderButtons`,
  `addMenuItems`, `headerFilters`, `rowFilter`, `filteredEmptyMessage`, `isItemReadonly`, `isItemInactive`,
  `getDeleteConfirmation`, `draftMode`, `cardTitleKey`/`cardSubtitleKeys`/`cardMetaKeys`/`cardInlineKeys`.
- **Kit mapping:** **NEW: editableGrid** (see Reusable elements).

### Generic array form — `app-generic-array-form` *(from code)*
- The same engine as the record form in a compact table-only flavour bound to an array inside a parent record (used
  by orderable ↔ resultable mappings, orders, vaccinations). Row labels: "Lab Order N", "Imaging Order N", "Procedure
  Order N", "Referral Order N", "Medication N", "Vaccination N"; delete confirmations "This Allergy", "This Diagnosis",
  … ; "Save at least one order before linking diagnoses."; "Adding items is currently blocked.".
- **Kit mapping:** NEW: editableGrid (variant `embedded`).

### Generic import dialog — `app-generic-import-dialog` *(from code; never used to import)*
- **Used by:** "Import from master list" inside visit notes (pull problems/medications/allergies… from the patient's
  master list into the note). Not a file import.
- **Layout:** header (title + "Close dialog" ×), optional description, then a **"Select All (N of M selected)"**
  tri-state checkbox and a list of **item cards** (checkbox, primary field, secondary fields with optional icons,
  notes, and an **"Already exists"** badge for duplicates — or a custom disabled reason, default "Not importable").
  Duplicates are pre-unchecked and disabled. Footer: Cancel + **"Import (N)"** (spinner + "Importing..." while busy;
  disabled when nothing is checked, loading, or load failed). Load error: "Failed to load Master List. Please check the
  backend connection and try again.". Unnamed items show "Unnamed Item".
- **Config:** `fetchData()`, `displayConfig{primaryField, secondaryFields[{field, label, icon, formatter}],
  notesField}`, `duplicateCheckConfig`, `existingItems`, `matchesExisting()`, `getItemImportState()`, `includeInactive`,
  `patientId`; returns the chosen items to the caller.
- **Kit mapping:** **NEW: pickListDialog** (checklist of candidate records with select-all, duplicate detection and a
  counted confirm) — distinct from a file **importWizard**, which master data needs (see Reusable elements).
- Related: `app-generic-export-dialog` / `app-generic-export-section-dialog` export master-list sections (PHR group).

### Generic search-select (lookup) dialog — `app-generic-search-select-dialog` *(from code)*
- Title, current-item card (label/value grid), search bar with inline spinner, results table (selectable rows,
  "billable" pill for codes), loading / hint / empty states and an optional empty-state action button with hint;
  Cancel. Used for catalog lookups (ODH, CPT/ICD codes).
- **Kit mapping:** **NEW: lookupDialog**.

## Flows

### F1. Create a hub (with a brand-new admin)
```mermaid
flowchart TD
  A["Hubs list"] -->|"+ Create hub"| B["Hub form: Name, State, Phone, Email"]
  B --> C{"Admin exists?"}
  C -->|yes| D["Select Admin combobox - GET /employee"]
  C -->|no| E["+ Create New User dialog"]
  E --> E1["POST /users/credential-check for e-mail and phone"]
  E1 -->|taken| E2["Toast: e-mail / phone already in use"] --> E
  E1 -->|free| E3["POST /users"] --> E4["POST /employee with userId, roleIds, clinicIds"]
  E4 --> E5["Toast: User created successfully and added to admin list!"] --> F["Refresh admin list"] --> D
  D --> G["Admin preview + invitation note"]
  G -->|"Create, enabled only when valid"| H["POST /hub"]
  H -->|ok| I["Toast: Hub created successfully - list reloads"]
  H -->|error| J["Error message - form stays open"]
```

### F2. Create / edit a clinic
```mermaid
flowchart TD
  A["Clinics list"] -->|"+ Add clinic"| B["Select Hub"]
  B --> C["City list filtered to the hub's state"]
  C --> D["Name, phone, address, fax, e-mails, city, ZIP, timezone"]
  D --> E["partner EHR RPM / CCM checkboxes + integration ids"]
  E --> F["Billing provider, supervising provider, billing-system facility"]
  F --> G["Admin: existing employee or + Create New User"]
  G --> H{"Create clicked"}
  H --> I{"RPM or CCM ticked?"}
  I -->|no| J["Confirm: partner EHR program not selected"]
  J -->|Cancel| D
  J -->|Continue| K["POST /clinic"]
  I -->|yes| K
  K -->|ok| L["Toast: Clinic created successfully - server registers the practice when a program is set"]
  K -->|error| M["Error dialog + form reset"]
  A -->|"row menu - Edit"| N["Edit: hub, name, address, city, ZIP locked - partner EHR chip in header"] --> H
```

### F3. Onboard a staff member
```mermaid
flowchart TD
  A["Staff list"] -->|"+ Add staff"| B["Identity: names, e-mail, DOB, phone, address"]
  B --> C["Access: clinics (multi), roles (multi)"]
  C --> D{"Any MEDICAL role?"}
  D -->|yes| E["EzClaim providers enabled; license card present"]
  D -->|no| F["EzClaim providers disabled and cleared"]
  E --> G["Staff type, DEA, NPI, e-prescribing e-mail, licenses"]
  F --> G
  G --> H["Password - create only"]
  H -->|Create| I{"Form valid?"}
  I -->|no| J["Toast: Please fill all required fields."]
  I -->|yes| K["credential-check e-mail + phone"]
  K -->|taken| L["Toast: already in use"]
  K -->|free| M["POST /employee/consultant-staff"]
  M -->|ok| N["Toast: Employee created successfully"]
  M -->|"error PARTNER_EHR_DUPLICATE_CREDENTIAL"| O["Confirm: create without partner EHR?"]
  O -->|"Create in app"| P["POST again with skipPartnerEhrSync = true"] --> N
  O -->|Close| B
```

### S1. Staff account status (`user.isActive`) — Super Admin only
```mermaid
stateDiagram-v2
  [*] --> Active: created
  Active --> Inactive: Mark Inactive - confirm Deactivate - PATCH users isActive false
  Inactive --> Active: Mark Active - confirm Activate - PATCH users isActive true
```
Guard: row must have `user.userId`; only roles that can open Staff (SA). Confirm texts: "Mark Staff Inactive" /
"Mark Staff Active". Effect on sign-in, sessions and schedules is server-side *(not visible)*.

### S2. Employee test flag (`user.isTestUser`)
```mermaid
stateDiagram-v2
  [*] --> Regular
  Regular --> Test: Mark as Test - needs VIEW_TEST_USER - confirm
  Test --> Regular: Mark as Normal - needs VIEW_TEST_USER - confirm
```
Write: `PATCH /employee/{employeeId} {isTestUser}`.

### S3. Insurance payer status (derived)
```mermaid
stateDiagram-v2
  [*] --> Active: synced from billing system
  Active --> Inactive: billing system sets payInactive
  Inactive --> Active: billing system clears payInactive
  Active --> MissingFromEZClaim: absent on a sync
  Inactive --> MissingFromEZClaim: absent on a sync
  MissingFromEZClaim --> Active: reappears on a later sync (inferred)
  note right of MissingFromEZClaim
    row dimmed, Edit disabled
  end note
```
Trigger: "Sync from EZClaim" (any role that can open the page) → `POST /ezclaim/insurance-companies/sync`.

### S4. Insurance availability per clinic
```mermaid
stateDiagram-v2
  [*] --> AllClinics: no assignment
  AllClinics --> Restricted: Edit - assign one or more clinics
  Restricted --> AllClinics: Edit - clear all clinics
  Restricted --> Restricted: change clinic set
```

### S5. External registry (partner EHR) link of a clinic / employee
```mermaid
stateDiagram-v2
  [*] --> Checking: edit form opens
  Checking --> Synced: linked
  Checking --> NotLinked: not linked
  Checking --> Unavailable: request failed
  NotLinked --> Checking: Sync with partner EHR or Refresh status
  Synced --> Checking: Refresh status
  Unavailable --> Checking: Refresh status
```
Clinic program value: `null` (not synced) · `RPM` · `CCM` · `RPM_CCM` (two checkboxes). Employee create may end
"created locally, partner EHR skipped" after the duplicate-credential confirm.

### S6. License status (per license)
Manual select **VERIFIED · UNVERIFIED · EXPIRED** (no automatic expiry from the date); badge map also knows ACTIVE,
PENDING, SUSPENDED, REVOKED; no license ⇒ "No License". Lists show only the first license's status.

### S7. Clinic holiday type
`FULL_DAY` (default) ⇄ `PARTIAL_DAY` (requires start < end inside clinic hours; not in the past); "Full Day" is
blocked for today once the clinic day has started.

### F4. Access to an admin page
```mermaid
flowchart LR
  U["User opens /dashboard/X"] --> G{"Has VIEW_X? SUPER_ADMIN always passes"}
  G -->|yes| P["Page renders - Add and Edit shown to everyone who can open it"]
  G -->|no| R["Silent redirect to landing: RC to Encounters, MA and HP to Services, NOTE_CLOSER to Visit note approval, others to first allowed menu item"]
```

## Entities

Types: `uuid`, `string`, `int`, `bool`, `date` (calendar date; the API often carries it as `…Int` = `YYYYMMDD`
integer), `datetime` (ISO). "UI rule" = enforced only by the front end.

### Hub
| Field | Type | Req | Enum / rule | Relation |
|---|---|---|---|---|
| id | uuid | auto | | |
| name | string | yes | UI rule: letters + spaces, ≤ 60 | |
| stateId | uuid | yes | | → State |
| phoneNumber | string (digits incl. country code) | yes | | |
| email | string \| null | UI-required | e-mail | |
| address | string \| null | no | not editable in UI | |
| adminId | uuid | yes | | → Employee (employeeId) |
| clinics | Clinic[] | – | | 1‥n |
| createdAt | datetime | auto | | |

### Clinic
| Field | Type | Req | Enum / rule | Relation |
|---|---|---|---|---|
| id | uuid | auto | | |
| hubId | uuid | yes | immutable after create (UI) | → Hub |
| name | string | yes | letters + spaces ≤ 60 (UI); immutable (UI) | |
| phoneNumber | string | yes | | |
| faxNumber | string \| null | no | | |
| email | string \| null | no | e-mail | |
| inboundFaxEmail | string \| null | no | e-mail | |
| address | string | yes | ≤ 150 (UI) / 190 (model); immutable (UI) | |
| cityId | uuid | yes | city ∈ hub's state; immutable (UI) | → City |
| zipCode | string | yes | 5 digits; immutable (UI) | |
| timezone | string \| null | no | IANA zone id (e.g. `America/Chicago`) | |
| adminId | uuid | yes | | → Employee |
| billingProviderId | uuid \| null | no | should have billing-system physician link (warning) | → Employee |
| supervisingProviderId | uuid \| null | no | employee with role SUPERVISING_PROVIDER | → Employee |
| ezClaimFacilityPhysicianId | string \| null | no | billing-system physician UUID of type "facility" | → EzClaimPhysician |
| locationId | string \| null | no | payment-processor location id | |
| scriptSurePracticeId | string \| null | no | e-prescribing practice id | |
| labcorpAccountNumber | string \| null | no | | |
| questAccountNumber | string \| null | no | | |
| googleReviewUrl | string \| null | no | URL (unchecked) | |
| partnerEhrProgram | enum \| null | no | `RPM` · `CCM` · `RPM_CCM` | external registry |
| _count.patients | int | read | | Patient[] |
| _count.employeesToClinic | int | read | | EmployeeClinic[] |
| createdAt | datetime | auto | | |
| (related) holidays | ClinicHoliday[] | | | 1‥n |
| (related) paymentDevices | PaymentDevice[] | | | 1‥n |
| (related) insurance assignments | InsuranceCompanyClinic[] | | | n‥m |

### ClinicHoliday
| Field | Type | Req | Enum / rule |
|---|---|---|---|
| clinicHolidayId | uuid | auto | |
| clinicId | uuid | yes | → Clinic |
| holidayName | string | yes | |
| date | date (ISO) | yes | not in the past (clinic tz) |
| holidayType | enum | yes | `FULL_DAY` · `PARTIAL_DAY` |
| startTime / endTime | time (minutes) | when PARTIAL_DAY | start < end, within clinic hours, start not past |
| repeatYearly | bool | no | default false |
| notes | string | no | |

### InsuranceCompany (billing-system payer)
| Field | Type | Req | Enum / rule | Relation |
|---|---|---|---|---|
| id | uuid | auto | | |
| payId | int | sync | billing-system payer key | |
| payName | string | sync | | |
| payExternalID | string \| null | sync | clearinghouse payer id | |
| payEligibilityPayerID | string \| null | sync | eligibility payer id | |
| payClassification | string \| null | sync | observed: Commercial, Government | |
| payPhoneNo | string \| null | sync | | |
| payAddr1, payCity, payState, payZip, payCityStateZipCC | string \| null | sync | | |
| payInactive | bool | sync | | |
| ezClaimAbsentAt | datetime \| null | sync | set when missing from billing system → read-only | |
| ezClaimLastSyncedAt | datetime | sync | | |
| clinics | {clinic{id,name}}[] | editable (`clinicIds`) | empty = all clinics | n‥m Clinic |
| (status) | derived | | `Active` · `Inactive` · `Missing from EZClaim` | |
| (TriZetto payer id) | ? | – | promised by subtitle, not in UI | open question |

### User (login identity)
| Field | Type | Req | Enum / rule |
|---|---|---|---|
| userId | uuid | auto | |
| email | string | yes | unique (credential-check) |
| phoneNumber | string | yes | unique (credential-check) |
| password | string (write-only) | yes on create | staff/consultant form: ≥8 upper/lower/digit/special; create-user dialog: ≥8 |
| firstName, lastName, fullName | string | yes | letters + spaces ≤ 60 (staff form) |
| gender | enum | create-user dialog | Male · Female · Other · Unknown · Prefer not to say |
| dateOfBirthInt / birthDate | date | staff: yes, not future | |
| address, cityId, stateId, zip | string / uuid | staff: yes | city ∈ state |
| emergencyContactName / Phone / Relation | string | no | Relation: Spouse · Parent · Child · Sibling · Friend · Other |
| scriptSureUserEmail | string \| null | no | |
| isActive | bool | – | toggled by Mark Active/Inactive |
| isTestUser | bool | – | toggled by Mark as Test/Normal |
| lastLogin | datetime \| null | read | "Never logged in" |
| roles | UserRole[] {roleId, role{name, roleType}} | ≥1 | |
| (direct permissions) | permissionId[] | – | Settings › User Permissions |

### Employee (staff / consultant profile)
| Field | Type | Req | Enum / rule | Relation |
|---|---|---|---|---|
| employeeId | uuid | auto | | |
| userId | uuid | yes | | → User (1:1) |
| employeeType | enum | yes | `STAFF` · `CONSULTANT` · (`CONTRACTOR` in badge map) | |
| staffType | enum \| null | no | `PROVIDER_MD` · `PROVIDER_DO` · `PROVIDER_NP` · `PROVIDER_PA` · `NURSE_RN` · `RECEPTIONIST` | drives RPM nurse/provider routing |
| consultantRole | enum | consultants | `GP` ("General Practitioner", aria "Medical Director Consultant") · `SPECIALIST` | |
| specialtyId | uuid | consultants | | → Specialty (`GET /specialty`) |
| employeeNo | string \| null | no | not editable in UI | |
| dea | string \| null | no | UI: alphanumeric ≤ 20 | |
| npi | string \| null | no | UI: digits ≤ 10 | |
| clinics | EmployeeClinic[] {clinic} | staff: ≥1 | | n‥m Clinic |
| licenses | License[] | no | | 1‥n |
| ezClaimPhysicians | {id(UUID), PhyName, PhyType}[] | no | MEDICAL roles only; ≤1 per PhyType | billing-system physicians |
| createdAt | datetime | auto | | |

### Consultant (an Employee with `employeeType = CONSULTANT`)
| Field | Type | Req | Enum / rule | Relation |
|---|---|---|---|---|
| employeeId / userId | uuid | auto | | → Employee / User |
| user.firstName, lastName, email, phoneNumber, address, cityId, stateId, zip | as User | yes | email/phone unique | → City, State |
| password | write-only | create | strong-password rule | |
| consultantRole | enum | yes | `GP` · `SPECIALIST` | |
| specialtyId | uuid | yes | | → Specialty |
| dea, npi | string | no | | |
| licenses | License[] (no `licenseType`) | no | | |
| clinics | – | – | **not assigned** in the consultant form (consultants are not tied to clinics here) | |
| user.isActive | bool | – | shown as Active/Inactive badge in details; no toggle on this page | |
| user.lastLogin, createdAt | datetime | read | | |

Observed data quirk: plain STAFF employees also carry `consultantRole: "GP"` (a default), so the field is only
meaningful when `employeeType = CONSULTANT`.

### License
| Field | Type | Req | Enum |
|---|---|---|---|
| licenseNumber | string | no | ≤ 25 |
| licenseType | enum | no (staff only) | `NP` · `APRN` · `LPN` · `RN` · `GN` · `TNP` · `OTHER` |
| issuingStateId | uuid | no | → State |
| expiryDateInt | date | no | |
| status | enum | no | `VERIFIED` · `UNVERIFIED` · `EXPIRED` (display also ACTIVE, PENDING, SUSPENDED, REVOKED, NO_LICENSE) |

### Role (as used here)
| Field | Type | Enum / values seen |
|---|---|---|
| id | uuid | |
| name | string | SUPER_ADMIN, HUB_ADMIN, CLINIC_ADMIN, RECEPTIONIST, PROVIDER, HEALTHCARE_PROVIDER, NURSE_RN, NURSE_LPN, LAB_TECHNICIAN, NOTE_CLOSER, BILLING_ADMIN, AUDITOR, SUPERVISING_PROVIDER, CONSULTANT, PATIENT (excluded from staff filters) |
| roleType | enum | `MEDICAL` · `NON_MEDICAL` |
| description, moduleId, permissions | | Settings group |

### Department · State · City · Specialty
| Entity | Fields |
|---|---|
| Department ("deparment" in API) | `deparmentId` uuid, `departmentName` string (required) |
| State | `stateId` uuid, `name` string (required) — no code/abbreviation |
| City | `cityId` uuid, `name` string (required), `stateId` → State (required) |
| Specialty | `id`, `name` (lookup) |

### PaymentDevice · PaymentMethod
| Entity | Fields |
|---|---|
| PaymentDevice | `paymentDeviceId` uuid; `clinicId` → Clinic (req); `deviceId` string (req, trimmed — terminal identifier/serial); `deviceName` string (req); `paymentMethodId` → PaymentMethod (req) |
| PaymentMethod | `paymentMethodId`, `methodName` (e.g. Cash, Stripe, Square …), `requiresReference` bool (list from `GET /payment-method?page=1`); devices may only use Square/Stripe methods |

### EzClaimPhysician (billing-system provider, read-only)
`UUID`, `PhyName`, `PhyType` ("facility" for clinic facilities; other types for rendering/billing physicians) —
`GET /ezclaim/getEzClaimPhysician` (unpaged array).

### PartnerEhrSync (read)
`{ linked: bool, partnerEhrId: string|null, message: string|null }` per `{clinic|employee|patient}/{id}`.

### OdhIndustry / OdhOccupation (catalog, read)
Catalog rows with code + name, searched "by name or code" via `GET /odh-catalog/industries|occupations`; referenced
from the patient Social History employment row as `globalIndustryCatalogId` / `globalOccupationCatalogId` with the
display text stored on the row.

### RPM assignment (consumer of staff)
`toActorType` (`SYSTEM` · `AI_AGENT` · `NURSE` · `PROVIDER` · `EMERGENCY`), `toEmployeeId?`, `reason?` (≤2000).

## Reusable elements

**Name map** — working names used in the screen sections above → the element this section specifies:
`worklistShell` → kit `pageHeader` + **`crudScreen`** · `menu` (row menu) → **`rowActions`** · `entityPreviewCard` → kit
`facts` (compact/tiles variant inside a `card`) · `detailSheet` → kit `dialog` (side sheet) + `facts` + `tabs` ·
`sideSheetForm` / `formSection` → kit `dialog` (side sheet) + `field` (form with sections) · `repeaterField` →
**`repeater`** · `syncStatusChip` → **`syncStatus`** · `badge` → kit `status` (tone pill) · `badgeGroup` →
**`badgeGroup`** · `banner` → **`notice`** (below) · `datePicker` / `timePicker` / `select` / `checkbox` → kit `field`
(date, time, enum-as-select, switch) or `choice` + `multiple` · `combobox` → kit `combobox` · `calendar` → kit `calendar`.

### NEW: `notice` (inline callout)
- **Purpose:** contextual info/warning inside forms and pages — e.g. "An invitation email will be sent…", "If none
  selected, this clinic will not be synced…", "Selected provider has no billing-system physician id", "Last synced
  …".
- **Props:** `tone` (info · warning · danger · success), `icon`, `title`, `text`, optional `action` (link/button),
  `dismissible`.
- **A11y:** `role="status"` (info) or `role="alert"` (danger); never colour-only.
- **Reuse:** every form with integration side effects; empty/error panels.

### R0. The generic master-data screen — **NEW: `crudScreen`** (composition, used for every admin/master-data page)

One declarative block per entity renders the whole page: header, toolbar, filters, table, row actions, bulk bar,
side-sheet form, detail sheet, import/export and the confirm/feedback plumbing. It replaces the nine near-identical
hand-built pages of the reference app (and fixes their gaps: no filters, no delete/archive, no export, no import,
hidden row actions, forms that lose input).

**Anatomy → kit elements**

| Region | Behaviour | Kit element |
|---|---|---|
| Header | title, one-line lead, scope chip (e.g. "All clinics" / selected clinic), primary action ("New hub"), secondary actions menu (Import, Export, Sync …), optional last-synced meta | `pageHeader` (actions slot) |
| Toolbar | search (debounced 300 ms, `/` to focus, Esc clears), quick filter chips (status, type, clinic, state, role), "Filters" button opening a sheet with all filters, active-filter chips with "Clear all", saved views (optional) | `filters` (chip bar + sheet variant) with a search `field` |
| Table | server paging/sort/filter; sticky header + first column; column chooser; density; status pills; badge groups with "+N"; row link opens the detail sheet; kebab per row (and right-click) for actions; selection checkboxes when bulk actions exist; responsive cards on phones | `dataTable` (+ extensions below) · `status` · `pagination` · `emptyState` |
| Row actions | View, Edit, Duplicate, Activate/Deactivate, Archive/Delete, custom (Mark as Test, Sync) — each with permission key, `disabled` + reason tooltip, optional confirm spec | **NEW: `rowActions`** |
| Bulk bar | appears when ≥1 row selected: "N selected", bulk actions (Activate, Deactivate, Assign clinics, Export selection, Delete), clear selection; per-item result report (succeeded / failed with reasons) | **NEW: `bulkBar`** |
| Create / edit | right **side sheet** (not a centred modal) with sections, inline validation, error summary at top, dirty-state guard on close ("Discard changes?"), sticky footer (Cancel · Save · Save & add another), keeps input on server errors, field-level server errors | `dialog` (variant side sheet) + `field` (form with no children draws fields) + `combobox` + `tabs`/sections |
| Detail | side sheet or page with header (name, status, key badges), `facts` sections, related lists (e.g. hub → clinics, clinic → staff/devices/holidays), activity/audit tab, Edit button in the sheet | `dialog` (side sheet) + `facts` + `tabs` + `dataTable` (related) |
| Import | upload CSV/XLSX → map columns → validate preview (row errors, duplicates) → confirm → result report; template download | **NEW: `importWizard`** (uses `steps`, `dataTable`, `field` file) |
| Export | "Export CSV / XLSX" of current filter or selection; column choice; background job + notification for large sets | **NEW: `exportMenu`** |
| Feedback | toasts (success/error with retry), confirm dialogs with explicit consequence text and typed confirmation for destructive bulk ops | `dialog` (confirm preset) + toast |
| States | loading skeleton rows; empty (first-run "Add your first hub" vs. "No results for ‹query›" with Clear filters); error panel with Retry (never raw HTML); permission-denied page instead of silent redirect | `emptyState` · `status` |

**Spec shape (what a manifest would hold — the "what", not the "how")**
```json
{ "el": "crudScreen", "entity": "Clinic",
  "title": "Clinics", "lead": "Practice locations, their hub, contact, billing and integrations.",
  "permissions": { "view": "VIEW_CLINICS", "create": "CLINIC_CREATE", "edit": "CLINIC_UPDATE", "archive": "CLINIC_ARCHIVE" },
  "search": ["name", "address", "hub.name"],
  "filters": [ {"field": "hubId", "kind": "relation"}, {"field": "state", "kind": "choice"}, {"field": "partnerEhrProgram", "kind": "chips"} ],
  "columns": [ {"field": "name", "link": true}, {"field": "hub.name"}, {"field": "city.name"}, {"field": "timezone", "hide": "md"},
               {"field": "admin.user.fullName", "label": "Admin"}, {"field": "_count.employees", "align": "end"}, {"field": "status", "status": true} ],
  "rowActions": ["view", "edit", {"action": "archive", "confirm": "archiveClinic"}],
  "bulk": ["export", "archive"],
  "form": { "sections": [
      {"title": "Profile", "fields": ["hubId", "name", "timezone"]},
      {"title": "Contact & address", "fields": ["phoneNumber", "faxNumber", "email", "inboundFaxEmail", "address", "cityId", "zipCode"]},
      {"title": "Billing", "fields": ["billingProviderId", "supervisingProviderId", "ezClaimFacilityPhysicianId"]},
      {"title": "Integrations", "fields": ["locationId", "scriptSurePracticeId", "labcorpAccountNumber", "questAccountNumber", "googleReviewUrl", "partnerEhrProgram"]},
      {"title": "Admin", "fields": ["adminId"]} ],
    "immutableAfterCreate": ["hubId"] },
  "detail": { "facts": ["…"], "related": ["employees", "paymentDevices", "holidays"], "audit": true },
  "import": { "columns": ["name", "state"], "dedupeBy": ["name", "state"] }, "export": true }
```

**Variants:** `lookup` (one or two fields: Departments, States, Cities, Specialties — inline add row in the table,
no side sheet needed), `synced` (Insurances: no create, "Sync now" + last-synced + per-row sync status, only local
overlay fields editable), `people` (Staff/Consultants: avatar column, status, roles/clinics badge groups, invite/
reset-password/deactivate actions), `devices` (Payment devices: health/status column, test-connection action).

**States:** loading (skeleton), empty-first-run, empty-filtered, error (retry), read-only (no manage permission →
buttons hidden, sheet opens read-only), saving (footer spinner, double-submit lock), partial bulk failure.

**Accessibility:** table with caption + column headers + `aria-sort`; row actions reachable by keyboard (kebab
button with `aria-label="Actions for ‹name›"`, menu with arrow keys); side sheet = dialog with focus trap, initial
focus on first field, Esc closes with dirty guard; error summary linked to fields; live region announcing result
counts and toasts; all icon buttons labelled (the reference app's "×" and "+" lack labels).

**i18n / formatting:** labels from text keys; dates/times in the selected clinic's timezone with the zone shown;
phone formatting by country; counts with thousands separators ("31,868 cities").

**Reused by:** every master-data screen in SOLACE Clinic (hubs, clinics, staff, consultants, insurances/payers,
departments, states, cities, specialties, payment devices, service catalog, CPT/ICD favourites, lab test catalogs,
roles) and the other CodeCraft apps' staff consoles (HAVEN hosts/listings admin, ShopCart products, VOLT studios).

### Kit extensions needed on `dataTable` (instead of new elements)
- **Server mode:** `source.server: true` with page/pageSize/sort/search/filters round-trip and total count
  ("Showing 1–10 of 40 hubs"), page-size choices, keyboard paging; the reference app's footer bug (Per page shows 5
  while 10 rows) is the anti-pattern.
- **Column types:** `badges` (array → chips with `max` and "+N" popover), `phone` (formatted, `tel:` link),
  `email` (`mailto:`), `datetime` (clinic timezone), `relation` (link to related record), `code` (monospace,
  copy button).
- **Row affordances:** `rowActions` slot (kebab + context menu), `selectable`, `rowClass` (dimmed/absent rows),
  sticky first column, column chooser, density toggle.

### NEW: `rowActions`
- **Purpose:** the per-row action menu (kebab button + right-click + keyboard `Shift+F10`), replacing "click
  anywhere on the row opens a menu".
- **Props:** `actions[]` {`id`, `label`, `icon`, `permission`, `visibleWhen` (row predicate), `disabledWhen` +
  `disabledReason`, `confirm` {title, message template with row fields, confirmText, tone}, `run` (API call or
  open sheet), `successToast`, `errorToast`}, `primary` (one action shown inline as a button).
- **Variants:** kebab only, kebab + primary, inline icon buttons (≤2 actions).
- **States:** busy per row (spinner on the kebab), disabled items with tooltip reason.
- **A11y:** `aria-haspopup="menu"`, menu items as `menuitem`, focus returns to the trigger.
- **Reuse:** every list in the product (encounters, services, appointments, faxes, orders).

### NEW: `bulkBar`
- **Purpose:** selection-driven actions on many rows with a per-item result report.
- **Props:** `selection` (ids), `actions[]` (same shape as rowActions + `minSelection`), `onClear`; result dialog
  listing successes/failures grouped by reason (pattern from the reference app's bulk-delete report).
- **A11y:** announces "N selected"; Esc clears selection.

### NEW: `importWizard`
- **Purpose:** bring master data in from a file (cities, states, departments, payers, staff) safely.
- **Steps:** Upload (CSV/XLSX, size limit, template download) → Map columns (auto-match by header, required columns
  flagged) → Validate (preview table with row-level errors and duplicates; options: skip invalid, update existing,
  create only) → Confirm ("Import 1,204 rows") → Result (created / updated / skipped / failed + downloadable error
  file).
- **Props:** `entity`, `columns` (field, label, required, parser), `dedupeBy`, `mode` (create | upsert), `dryRun`.
- **Kit:** composed from `steps`, `dataTable`, `field` (file), `status`, `dialog` (full screen).
- **Note:** the reference app's "generic import dialog" is a **pick list from another record set** (see
  `pickListDialog`), not a file import; no admin screen in the reference app supports import or export.

### NEW: `exportMenu`
- **Purpose:** export the current view (filters + sort + visible columns) or the selection.
- **Props:** `formats` (csv, xlsx, pdf), `scope` (view | selection | all), `columns`, `async` threshold (large exports
  run as a job and notify).

### NEW: `pickListDialog`
- **Purpose:** choose records from a candidate list to copy into the current record (import from master list, add
  clinics to a payer, add staff to a clinic).
- **Props:** `fetch`, `primary`, `secondary[]` (with icons/formatters), `notes`, `isDuplicate`/`disabledReason`,
  `confirmLabel` ("Import (N)"); select-all tri-state with "(N of M selected)"; load error with retry.

### NEW: `editableGrid`
- **Purpose:** inline-editable list of child records with per-field autosave (the reference app's generic record/
  array form), for clinical lists and for admin child collections (licenses, clinic hours, holidays, device list).
- **Props:** `columns[]` (field type: text, number, date with precision, datetime, select, checkbox, autocomplete/
  lookup, unit value), `required`, `orderable`, `softDelete` + undo, `bulkDelete`, `readOnlyWhen`, `lockedWhen`,
  `layout` (table | cards | list), `autosave` (blur | explicit), `onConflict`.
- **States:** saving per row, saved tick, failed with revert + message, incomplete new row auto-removed (with
  notice), read-only.
- **A11y:** grid semantics (arrow keys between cells, Enter to edit, Esc to cancel), row headers, announced saves.

### NEW: `repeater` (repeatable sub-form inside a form)
- **Purpose:** 0‥n structured sub-records edited with the parent (licenses on staff/consultants, emergency contacts,
  addresses).
- **Props:** `item` (fields), `min`, `max`, `addLabel` ("Add license"), `removeConfirm`, `emptyText`, `summary`
  (collapsed one-line view per item, e.g. "RN · TX · exp 05/2027 · Verified").
- **Rule hooks:** `requiredWhen` (e.g. license required when a clinical role is chosen), `autoAddFirstWhen`.

### NEW: `syncStatus` (external-system link chip)
- **Purpose:** show and repair the link between a local record and an external system (remote-monitoring
  registry, billing system, e-prescribing, payment processor).
- **Props:** `system` (name, logo), `status` (checking | linked | not_linked | error), `externalId`, `message`,
  `lastSyncedAt`, actions `refresh`, `sync` (with permission), `details` popover.
- **Variants:** chip (header), row cell, banner (when a required link is missing, e.g. "Billing provider has no
  billing-system physician id").
- **Reuse:** clinics, staff, patients, payers, payment devices.

### `field` additions (kit element, new input kinds)
- `phone` — country select + mask + E.164 value + uniqueness check hook (reference: +1 default, 5 countries).
- `timezone` — searchable select grouped by region with current offset ("(GMT−06:00) America/Chicago").
- `password` — strength meter + policy list (one policy for every create path).
- `npi` / `dea` / `zip` — format masks with **consistent** messages (the reference app's messages contradict its
  validators).
- relation pickers use `combobox` with secondary text (e-mail/role) to disambiguate same-name people.

### NEW: `badgeGroup` (if not folded into `dataTable` column type `badges`)
- Chips with tone per value, `max` visible + "+N" popover listing the rest; empty text ("No clinics"). Used for
  roles and clinics on staff rows and in detail sheets.

### NEW: `lookupDialog`
- Searchable catalog picker (code + name, "billable"/"retired" flags, current-value card, empty-state action) for
  ODH industries/occupations, ICD/CPT codes, vaccine CVX, lab catalogs.

## Open questions

1. **Server-side permissions for writes.** The UI shows Add/Edit to every role that can open a page (e.g. receptionist
   and medical assistant on Insurances/Departments/States/Payment devices; receptionist on Cities). Whether the API
   rejects their writes could not be tested (look-only). Tokens carry `CITIES_CREATE_RECORD/UPDATE_RECORD` for
   RC/MA but no `HUB_*`, `CLINIC_*`, `EMPLOYEE_*`, `DEPARTMENT_*`, `STATE_*`, `PAYMENTDEVICE_*` write keys.
2. **Delete / archive.** No UI exists for deleting or archiving hubs, clinics, departments, states, cities, devices or
   consultants; `DELETE` endpoints exist in the list services (`/hub/{id}`, `/clinic/{id}`, `/deparment/{id}`,
   `/employee/{id}`, `/employee/consultant/{id}`) — unknown whether the server allows them or cascades.
3. **TriZetto payer id.** The Insurances subtitle says admins can "set TriZetto Payer ID", but the edit form only has
   clinic assignment. Field name, storage and use (claims/eligibility routing) unknown.
4. **What the sync does.** Payload/result of `POST /ezclaim/insurance-companies/sync` (counts, duration, conflict
   rules), whether it runs on a schedule, and whether `ezClaimAbsentAt` rows ever revive — not observable.
5. **Invitation e-mail.** Forms promise "An invitation email will be sent…", yet staff/consultant/create-user flows
   require the admin to type a password. Whether an e-mail is sent, and its content/expiry, is unknown.
6. **Staff list scope.** The list reloads on clinic switch; whether the server filters by the selected clinic, by
   the user's clinics, or not at all for Super Admin was not verifiable without switching clinics (a state change we
   avoided).
7. **Departments usage.** Where departments are consumed (appointments? services? staff?) is not visible in this
   group; there is no department ↔ clinic or ↔ staff link in these forms.
8. **Hub/clinic admin semantics.** Whether choosing an employee as hub/clinic admin grants them a role (HUB_ADMIN /
   CLINIC_ADMIN) or extra scope automatically is server-side.
9. **Clinic immutability.** Name, address, city, ZIP and hub are disabled on edit — business reason (claims history?
   external registry?) and the path to correct a typo are unknown.
10. **Test users.** Effect of `isTestUser` (excluded from reports/billing? hidden from lists?) beyond the label.
11. **Payment devices.** Processor (terminal provider), how `deviceId` is obtained/paired, and how `Payment Location
    ID` on the clinic relates to devices are not documented in the UI.
12. **Consultants page discoverability.** Whether its absence from the menu is intentional (deprecated?) — the
    Inventory module route reuses `VIEW_CONSULTANTS`, suggesting a copy-paste permission.
13. **Provider credentials.** The staff form has no signature image, taxonomy code, specialty (consultants only),
    state-license-to-clinic mapping or supervising-physician relationship per provider (supervising provider exists
    only as a clinic-level setting); where signed documents get the provider's signature from is outside this group
    (no `signature*` field exists in any admin form — the only `signatureUrl` in the code is the patient consent).
14. **Live API was intermittently down (HTTP 502 / "internet disconnected") during this session**; some list
    payload shapes are therefore taken from the front-end mappers rather than live responses (marked *(from code)*).

