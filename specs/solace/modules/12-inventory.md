# Inventory management (and leftover screens)

> Part of the SOLACE Clinic spec ([README](../README.md)). Written from a look-only exploration of the reference app (28 Oct 2026); *(from code)* = read from its front-end code, *(inferred)* = an action not executed.

> Sources: guarded browser walk as SA and RC/MA/HP (look-only), read-only GET probes, and the module's code
> (`InventoryManagementModule`, one lazy chunk; facts marked *(from code)*). Nothing was saved, created, edited,
> transferred or deleted.

## Overview

**What it is.** A small, self-contained asset/consumables tracker bolted onto the reference app. Its data model is a
four-level chain:

1. **Category** – a bucket of item types with a priority-like *classification* (High / Medium / Low Priority).
2. **Item definition** – the catalogue entry ("what the thing is"): name, free-text type, brand, category,
   classification, *tracking mode* (Quantity Based vs Single Item), owner, supplier, unit price.
3. **Trackable item** – a physical stock record of one item definition: a quantity (a lot of N units) or a single
   serialised unit (SKU + serial number), a *current status* (In Stock, In Transit, Consumed, Lost, Broken, Given Away,
   Donated) and its current holder (a staff **user** and/or a **location** = a clinic).
4. **Transfer** – a movement / status-change record for a trackable item: quantity, status, from user/location → to
   user/location, date, note, and an optional **parent transfer**. Parent links form a **custody tree** per item
   ("hierarchy"): a lot is handed to person A, A passes part of it to B and C, and so on; each node keeps a
   *remaining quantity*.

Plus two read-only roll-ups: an **Overview** (KPI tiles) and **User Inventory** (how many units each user holds).

**Who uses it (as built).** Intended for inventory managers / hub & clinic admins (the role list in code includes
`INVENTORY_MANAGER` "InvM", `INVENTORY_ADMIN` "InvA", `HUB_ADMIN`, `CLINIC_ADMIN`), but the client applies **no
permission check at all**: the route has a guard that only demands staff access and no `data.permission`, and nothing
inside the module is hidden by permission *(from code)*. All four test roles (SA, RC, MA, HP) open it and see the same
pills and buttons ("+ Add Trackable Item", "↻ Refresh", "Clear Filters", …) *(observed for all four)*. Note: the
lead's route table (`routes-from-code.txt`) shows `VIEW_CONSULTANTS` for this route — that is the *next* route's key;
the inventory route itself has none. Scoping is meant to happen on the server: the shell asks the main API
"what inventory can I see" (`/inventory-assignments/my-access` → `isSuperAdmin` → chip "Super Admin" or "Scoped
Access"), and the role-permission matrix (settings) has an **Inventory** group with two scope permissions:
`INVENTORY_ACCESS_ADMINISTERED_HUBS` – "Inventory of every hub the user administers" and
`INVENTORY_ACCESS_ADMINISTERED_CLINICS` – "Inventory of every clinic the user administers" *(from code)*. None of the
four test roles holds either.

**How it is reached.** It is **not in the main navigation** (top bar, vertical rail, "More" → Clinical /
Administration menus contain no Inventory entry) *(from code + observed)*. The only links are (a) typing
`/dashboard/inventory` and (b) a legacy phone-width drawer titled "Admin Dashboard" (`app-sidebar`, opened by the
hamburger in the top toolbar below 768 px) that lists just "Doctor Calendar" and "Inventory" *(from code)*. The
activity tracker logs `/dashboard/inventory*` as entity "Inventory" *(from code)*.

**Back ends.** Unlike every other module it talks to **two separate hosts** besides the main API:
- an **inventory API** (`inventoryApiUrl`, env host `inventory.<env-domain>`; code fallback `http://localhost:3003`) for
  categories, item definitions, trackable items, transfers, stats and the hierarchy;
- a **location API** (`locationApiUrl`, host `location.<env-domain>`; fallback `:3002`) for the list of clinics used as
  "locations";
- the main API for users (`GET /apis/v1/users?page=1&per_page=1000`) and access (`/apis/v1/inventory-assignments/*`).
The HTTP interceptor adds `Authorization: Bearer`, `Accept: application/json`, `x-clinic-id` (selected clinic) and
`X-Timezone` to the inventory and location hosts too *(from code)*. A 401 from any of them would log the user out
(global interceptor rule) *(from code)*.

**State in this environment (important).** The module is **non-functional here**: the inventory and location hosts
have **no DNS records** (`ERR_NAME_NOT_RESOLVED` for every call) and the main API answers
`404 "Cannot GET /apis/v1/inventory-assignments/my-access"` (the endpoint does not exist). So every page renders its
error state, every dropdown fed by those hosts is empty, and no real inventory record could be seen. Screens, fields,
rules and payloads below are therefore *observed for layout/empty/error states* and *(from code)* for everything that
needs data. The users list (main API) does load: 1000 of the 1295 users (see Module-wide rules).

**Connections to other modules.** None in code. No reference to trackable items, transfers or item definitions exists
outside this module: services/encounters, specimens, payment devices, RPM devices, hubs and patients do not consume or
produce inventory *(from code: grep of the whole bundle)*. "Locations" are clinics only (hubs are not offered,
although the page subtitle says "across hubs and clinics"). "Users" are all staff users from the main API. Any link to
clinical workflows (consume a vaccine on an encounter, issue an RPM device to a patient, stock a specimen kit) would be
new design for SOLACE. (`app-transfer-cell`, despite its name, belongs to the RPM escalation table, not to inventory —
see Leftover screens.)

**Look and feel.** Hand-rolled, prototype-grade UI, different from the rest of the app (which uses Angular Material):
custom overlay modals, native `<select>`s, emoji icons (📁 📦 👁 ✏️ 🗑️ 🌳 ↔ 💾 ⏳ ✅ 👤 📭 🚚 ❌ 🎉), `window.confirm()`
for deletes, heavy `console.log` of entity data.

## Screen inventory

Roles: SA = Super admin, RC = Receptionist, MA = Medical assistant (nurse), HP = Healthcare provider. "✓" = can open;
all four see identical controls (no permission gating in the client).

| Screen | Route / how to open | SA | RC | MA | HP | Kind |
|---|---|---|---|---|---|---|
| Inventory shell (header, access chip/alert, pill nav) | `/dashboard/inventory` → redirects to `/dashboard/inventory/overview`; phone drawer "Admin Dashboard" → Inventory | ✓ | ✓ | ✓ | ✓ | page frame |
| Overview (inventory dashboard) | `/dashboard/inventory/overview`; pill "Overview" | ✓ | ✓ | ✓ | ✓ | tab page |
| Category list | `/dashboard/inventory/categories`; pill "Categories" | ✓ | ✓ | ✓ | ✓ | tab page |
| Category form (create / edit) | "+ Create Category" (header or empty state); row ✏️ | ✓ | ✓ | ✓ | ✓ | dialog |
| Category details | row 👁 | ✓ | ✓ | ✓ | ✓ | dialog |
| Delete category confirm | row 🗑️ | ✓ | ✓ | ✓ | ✓ | browser confirm |
| Item definition list | `/dashboard/inventory/item-definitions`; pill "Item Definitions" | ✓ | ✓ | ✓ | ✓ | tab page |
| Item definition form (create / edit) | "+ Create Item Definition" (header or empty state); row ✏️ | ✓ | ✓ | ✓ | ✓ | dialog |
| Item definition details | row 👁 | ✓ | ✓ | ✓ | ✓ | dialog |
| Delete item definition confirm | row 🗑️ | ✓ | ✓ | ✓ | ✓ | browser confirm |
| Trackable item list (+ KPI row) | `/dashboard/inventory/trackable-items`; pill "Trackable Items" | ✓ | ✓ | ✓ | ✓ | tab page |
| Trackable item form (create / edit) | "+ Add Trackable Item" (header or empty state); row ✏️ | ✓ | ✓ | ✓ | ✓ | dialog |
| Trackable item details | row 👁 | ✓ | ✓ | ✓ | ✓ | dialog |
| Transfer hierarchy (custody tree) | row 🌳 "View Hierarchy" (only when the item has ≥1 transfer) | ✓ | ✓ | ✓ | ✓ | dialog |
| Transfer list | `/dashboard/inventory/transfer-items`; pill "Transfers" | ✓ | ✓ | ✓ | ✓ | tab page |
| Transfer form (create / edit / quick transfer) | "+ Create Transfer" (header or empty state); row ✏️; row ↔ "Quick Transfer" | ✓ | ✓ | ✓ | ✓ | dialog |
| Transfer details | row 👁 | ✓ | ✓ | ✓ | ✓ | dialog |
| User inventory distribution | `/dashboard/inventory/user-stats`; pill "User Inventory" | ✓ | ✓ | ✓ | ✓ | tab page |
| "Admin Dashboard" phone drawer (entry point) | top-toolbar ☰ below 768 px | ✓* | ✓ | ✓* | ✓* | drawer |

\* only for users whose navigation is the top bar (observed for RC); users on the vertical rail (observed for SA) have
no ☰ and cannot open it.

Not present anywhere: delete for trackable items (service method exists, no button), delete/cancel for transfers,
approve/receive actions, CSV export, print, import, barcode scan.

---

## Inventory shell (`app-inventory-shell`)
- **Route / entry:** `/dashboard/inventory` (empty child redirects to `overview`). Children: `overview`, `categories`,
  `item-definitions`, `trackable-items`, `transfer-items`, `user-stats`. Unknown children fall through to the app's
  `**` → login redirect.
- **Roles:** SA/RC/MA/HP all open it. Guard: staff session only; no permission key *(from code)*.
- **Purpose:** frame with title, the caller's inventory access level and a pill navigation between the six pages.
- **Layout:** page padding 24 px → header row (left: h1 "Inventory Management", lead "Monitor and manage categories,
  items, and transfers across hubs and clinics."; right: access chip) → red access alert (full width, when access
  failed) → pill nav (wraps) → white rounded content card (padding 24 px, soft shadow) hosting the child page.
- **Data shown:**
  - Access chip (only when `my-access` loads): uppercase small label "ACCESS LEVEL:" + value "Super Admin" (blue text)
    or "Scoped Access" (from `isSuperAdmin`).
  - Access alert: "Unable to load inventory access. Please ensure you have the correct permissions." — *observed for
    every role* (endpoint 404).
  - Pills, in order: Overview · Categories · Item Definitions · Trackable Items · Transfers · User Inventory. Active
    pill = solid blue with white text (active test: current URL *contains* the pill's route).
- **Actions:** pill click → child route (no reload of the shell).
- **States:** access loading (nothing shown), access error (alert), access ok (chip). The access result does **not**
  hide or disable anything — purely informational.
- **API:** `GET /apis/v1/inventory-assignments/my-access` → `{ isSuperAdmin, … }` (404 here). Service also has
  `GET …/accessible-clinics` and `GET …/accessible-hubs` (unused by any screen) *(from code)*.
- **Rules:** none client-side.
- **UX notes:** hidden module (no desktop nav entry); permanent red banner even for super admins makes every page look
  broken; the access level should drive what the user can see/do, and say *which* hubs/clinics are in scope.
- **Kit mapping:** header → `pageHeader` (title, lead, `status` chip as aside); alert → **NEW: `banner`**; pill nav →
  `tabs` (pills variant, URL sync); content card → `card`/layout.

## Overview (`app-inventory-dashboard`)
- **Route / entry:** `/dashboard/inventory/overview` (default child); pill "Overview".
- **Roles:** all four; identical.
- **Purpose:** at-a-glance totals of the catalogue and of stock by state.
- **Layout:** two responsive grids of tiles (auto-fit, min 180 px): row 1 "stats" (4 neutral tiles), row 2 "status"
  (4 tinted tiles). Each tile: uppercase small grey label above a 32 px bold number.
- **Data shown:**
  | Tile | Source *(from code)* | Tint |
  |---|---|---|
  | Categories | total of `GET /category?limit=1` | neutral |
  | Item Definitions | total of `GET /item-definition?limit=1` | neutral |
  | Trackable Items | total of `GET /trackable-item?limit=500` | neutral |
  | Transfers | total of `GET /transfer-item?limit=1` | neutral |
  | In Stock | `stats.inStock`, else count of items with status IN among the first 500 | green ("success") |
  | In Transit | `stats.inTransit`, else count of status TRANSFER | amber ("warning") |
  | Assigned | `stats.assigned`, else items with a user or a location | indigo ("info") |
  | Unassigned | `stats.unassigned`, else first-500 count − assigned | slate ("neutral") |
  Totals are read from `pagination.total`, else `meta.total`, else array length.
- **Actions:** none (no drill-down, no refresh button, no date range).
- **States:** loading "Loading inventory statistics..." (grey box); error "Unable to load inventory statistics at the
  moment." (red box, centred) — *observed for every role*; the five calls are joined, so **one failing call blanks the
  whole page**; no empty state (zeros).
- **API:** `GET /category?limit=1`, `GET /item-definition?limit=1`, `GET /trackable-item?limit=500`,
  `GET /transfer-item?limit=1`, `GET /trackable-item/stats` → `{ inStock, inTransit, assigned, unassigned }` (overview
  names) *(from code)*.
- **Rules:** client fallback counts only see the first 500 items; "In Transit" is amber here but blue everywhere else.
- **UX notes:** no Out-of-circulation (consumed/lost/broken…) tile although the trackable list has one; tiles are not
  clickable; nothing about low stock, expiries or recent movements — the obvious needs of a clinic stock room.
- **Kit mapping:** tiles → **NEW: `statTile`** (KPI row); error box → **NEW: `banner`**.

## Category list (`app-category-list`)
- **Route / entry:** `/dashboard/inventory/categories`; pill "Categories".
- **Roles:** all four; identical (create/edit/delete visible to everyone).
- **Purpose:** maintain categories.
- **Layout:** header row (h2 "Category Management", lead "Manage inventory categories and classifications"; right:
  primary "+ Create Category", secondary "↻ Refresh" — disabled while loading) → grey filter panel (grid: Search,
  Classification; "Clear Filters" outline button bottom-right) → error banner → table / empty state.
- **Data shown (table):**
  | Column | Content / format | Sort |
  |---|---|---|
  | Name | 📁 + category name | client, default asc |
  | Description | text or "—" | – |
  | Classification | pill: "High Priority" (red), "Medium Priority" (amber), "Low Priority" (green); unknown → grey | client |
  | Last Updated | `updatedAt`, short date-time (e.g. `10/28/26, 3:04 PM`, browser time zone) | client |
  | Actions | 👁 View · ✏️ Edit · 🗑️ Delete (icon buttons with `title`) | – |
  Sort: click a sortable header; same header toggles asc/desc; arrow ↑/↓ after the active header. No pagination: loads
  `limit=100` and shows them all; no row click (only the icons).
- **Filters / search (client-side, instant):** Search (placeholder "Search by name, description...") matches name,
  description or classification code, case-insensitive substring. Classification select: "All Classifications",
  "High Priority", "Medium Priority", "Low Priority". "Clear Filters" resets both.
- **Actions:**
  - "+ Create Category" / empty-state "Create Category" → Category form (create).
  - ✏️ → Category form (edit, prefilled). 👁 → Category details.
  - 🗑️ → `confirm('Are you sure you want to delete the category "<name>"? This action cannot be undone.')` → OK:
    `DELETE /category/:id` → list reloads; error → banner with the server message or "Failed to delete category"
    *(from code; not clicked)*.
  - "↻ Refresh" → reload.
- **States:** loading = spinner + "Loading categories..."; error banner "⚠ Failed to load categories." (observed);
  empty = 📁 "No Categories found" + "No categories match your search criteria. Try adjusting your filters." (filters
  active) or "Get started by creating a new category." + button "Create Category". *Observed:* error banner **and**
  empty state render together when the load fails.
- **API:** `GET /category?limit=100` → array or `{ data[], pagination.total }` of `{ id, name, description,
  classification, createdAt, updatedAt }`; `DELETE /category/:id`.
- **Rules:** client search/sort only over the first 100 categories; no guard against deleting a category that still has
  item definitions (server decides) *(inferred)*.
- **UX notes:** emoji icons; destructive delete via browser confirm; "classification" reads like priority but means
  nothing elsewhere in the module (no behaviour attached).
- **Kit mapping:** `pageHeader` (actions) · `filters` (search + select) · `dataTable` (status column, row actions) ·
  `status` (classification) · `emptyState` · `dialog` (confirm preset) · **NEW: `banner`**.

### Category form (`app-category-form`) — dialog
- **Entry:** "+ Create Category" (create) or row ✏️ (edit).
- **Layout:** centred overlay (max 768 px wide, 90 vh, scrolls) → header (h2 "Create Category" / "Edit Category",
  "×") → alerts → fields → footer ("Cancel" outline, primary submit).
- **Fields:**
  | Label | Control | Req | Validation + exact message | Options | Default |
  |---|---|---|---|---|---|
  | Category Name * | text, placeholder "e.g., Medical Equipment" | yes | on submit: blank/whitespace → "Category name is required" | – | "" |
  | Description | textarea 3 rows, placeholder "Optional description for this category" | no | – | – | "" |
  | Classification * | select | yes | none client-side | High Priority, Medium Priority, Low Priority (codes HIGH, MEDIUM, LOW) | Medium Priority |
  The form is `novalidate` (observed); there is **no inline validation** — errors appear only after submit, one at a
  time, in a red "⚠ …" alert above the fields.
- **Actions:** submit "Create Category" / "Update Category" → `POST /category` or `PATCH /category/:id` with
  `{ name, description?, classification }` (empty strings dropped) → green "✓ Category created successfully!" /
  "✓ Category updated successfully!" → closes after 1 s and the list reloads. While saving: button "Saving...", all
  inputs and × disabled. Server error → message or "Failed to save category" *(from code; not submitted)*. Cancel / × /
  click on the backdrop → close without saving, no "discard changes?" prompt.
- **Behaviour of every inventory dialog (observed on this one, same markup in all eight):** Escape does **nothing**;
  focus stays on the page button that opened it; Tab walks out of the dialog into the page (no focus trap); no
  `role="dialog"`, `aria-modal` or label on "×"; the left navigation rail stays clickable *above* the dimmed backdrop;
  a whitespace-only name passes the field's `required` state (only the submit check trims).
- **Kit mapping:** `dialog` + `field` (text, long text, enum select) + **NEW: `banner`** (success/error).

### Category details (`app-category-view`) — dialog
- **Entry:** row 👁.
- **Layout:** header (h2 "Category Details", subtitle = name, ×) → sections: "Basic Information" (grid: Category Name;
  Classification pill) → "Description" (only if any) → "Metadata" (Created At; Last Updated) → footer "Close".
- **Data:** Created At = medium date-time in the clinic time zone; Last Updated = medium date-time in the browser time
  zone (two different formatters) *(from code)*.
- **Actions:** Close / × / backdrop. No "Edit" from the view.
- **Kit mapping:** `dialog` + `facts` + `status`.

## Item definition list (`app-item-definition-list`)
- **Route / entry:** `/dashboard/inventory/item-definitions`; pill "Item Definitions".
- **Roles:** all four; identical.
- **Purpose:** maintain the catalogue of item types.
- **Layout:** header (h2 "Item Definition Management", lead "Manage item definitions and specifications"; "+ Create
  Item Definition", "↻ Refresh") → filter panel (Search, Category, Classification, Tracking Mode, "Clear Filters") →
  banner → table / empty state.
- **Data shown (table):**
  | Column | Content / format | Sort |
  |---|---|---|
  | Name | 📦 + name | client, default asc |
  | Brand | text or "—" | – |
  | Type | free text (e.g. "Medical Device") | client |
  | Category | category name looked up from the category list (falls back to the raw id) | – |
  | Classification | pill High/Medium/Low Priority (red/amber/green) | client |
  | Tracking Mode | "Quantity Based" / "Single Item" | – |
  | Price | "$" + 2 decimals, or "—" | – |
  | Actions | 👁 · ✏️ · 🗑️ | – |
  No pagination (first 100). No row click.
- **Filters (client-side, instant):** Search (placeholder "Search by name, brand, type...") across name, brand, type,
  classification, description, supplier, owner. Category select ("All Categories" + names; disabled while categories
  load). Classification ("All Classifications" + 3). Tracking Mode ("All Modes", "Quantity Based", "Single Item").
  "Clear Filters".
- **Actions:** create / edit / view as for categories. 🗑️ → `confirm('Are you sure you want to delete the item
  definition "<name>"? This action cannot be undone.')` → `DELETE /item-definition/:id`; error → "Failed to delete item
  definition" or server message *(from code)*.
- **States:** "Loading item definitions..."; "⚠ Failed to load item definitions." (observed); empty 📦 "No Item
  Definitions found" + "No item definitions match your search criteria. Try adjusting your filters." / "Get started by
  creating a new item definition." + "Create Item Definition".
- **API:** `GET /item-definition?limit=100&include=category`, `GET /category?limit=100` (filter + names),
  `DELETE /item-definition/:id`.
- **UX notes:** Price has no currency setting (always "$"); "Type" is free text next to a real Category (two
  overlapping taxonomies); no unit of measure, no pack size, no reorder level.
- **Kit mapping:** `pageHeader` · `filters` · `dataTable` · `status` · `emptyState` · `dialog` (confirm) · `banner` (NEW).

### Item definition form (`app-item-definition-form`) — dialog
- **Entry:** "+ Create Item Definition" or row ✏️. On open it loads categories (`GET /category?limit=100`).
- **Fields** (two-column rows on wide screens, one column under 640 px):
  | Label | Control | Req | Validation + exact message (submit-time, first failure only) | Options / format | Default |
  |---|---|---|---|---|---|
  | Item Name * | text, "e.g., Stethoscope" | yes | "Item name is required" | – | "" |
  | Type * | text, "e.g., Medical Device" | yes | "Item type is required" | free text | "" |
  | Brand | text, "e.g., 3M" | no | – | – | "" |
  | Category * | select ("Select Category"; "Loading..." while loading; disabled while loading) | yes | "Category is required" | category names | none |
  | Description | textarea 3 rows, "Optional description for this item" | no | – | – | "" |
  | Classification * | select | yes | – | High / Medium / Low Priority | Medium Priority |
  | Tracking Mode * | select | yes | – | "Quantity Based" (QUANTITY), "Single Item" (SINGLE) | Quantity Based |
  | Owner | text, "e.g., Clinic Name" | no | – | free text | "" |
  | Supplier | text, "e.g., Medical Supply Co." | no | – | free text | "" |
  | Price | number, placeholder "0.00", step 0.01, min 0 (HTML only, not enforced) | no | parsed as float; dropped if blank/NaN | – | empty |
  Observed with the API down: the Category select offers only "Select Category". Observed: the Price box accepts a
  typed negative ("-5") — `min 0` is not enforced and the client sends whatever parses.
- **Actions:** submit "Create Item Definition" / "Update Item Definition" → `POST /item-definition` or
  `PATCH /item-definition/:id` with `{ name, type, brand?, categoryId, description?, classification, trackingMode,
  owner?, supplier?, price? }` → "✓ Item Definition created successfully!" / "… updated successfully!" → close after 1 s.
  Saving: "Saving...", fields disabled. Error → message or "Failed to save item definition" *(from code)*.
- **Rules:** changing Tracking Mode of a definition that already has stock is allowed client-side.
- **Kit mapping:** `dialog` + `field` (text, enum, money) + `combobox` (category) + `banner` (NEW).

### Item definition details (`app-item-definition-view`) — dialog
- **Layout:** h2 "Item Definition Details" + subtitle name → "Basic Information": Item Name, Type, Brand (if any),
  Category (if included), Classification pill, Tracking Mode → "Description" (if any) → "Additional Information" (if
  owner/supplier/price): Owner, Supplier, Price ("$" 2 dp) → "Metadata": Created At (clinic tz), Last Updated
  (browser tz) → "Close".
- **Kit mapping:** `dialog` + `facts` + `status`.

## Trackable item list (`app-trackable-item-list`)
- **Route / entry:** `/dashboard/inventory/trackable-items`; pill "Trackable Items".
- **Roles:** all four; identical (observed SA, RC).
- **Purpose:** the stock ledger — every lot / unit, its status and holder.
- **Layout:** header (h2 "Trackable Item Management", lead "Manage trackable items and inventory"; "+ Add Trackable
  Item", "↻ Refresh") → KPI row (only when stats load) → filter panel (5 filters + "Clear Filters") → banner → table
  with pagination / empty state.
- **KPI row** (6 white cards: emoji, value, label) *(from code; not rendered here)*: 📦 Total Items (`stats.total`) ·
  ✅ In Stock (`inStatus`) · 👤 Assigned (`assigned`) · 📭 Unassigned (`unassigned`) · 🚚 In Transit (`inTransfer`) ·
  ❌ Out of Circulation (`outStatus`). Note the field names differ from the Overview's (`inStock`, `inTransit`).
- **Filters (server-side; every change reloads page 1 at once, search fires on each keystroke):**
  | Filter | Control | Options | Param |
  |---|---|---|---|
  | Search | text, "Search by SKU, serial number, item name, brand, or type..." | – | `search` |
  | Item Definition | select | "All Items" + "<name> (<brand>) - <type>" | `itemDefinitionId` |
  | Status | select | "All Statuses", In Stock, In Transit, Consumed, Lost, Broken, Given Away, Donated | `currentStatus` |
  | Assigned To User | select (disabled while loading) | "All Users" + "Full Name (email)" ×1000 | `assignedToUser` |
  | Assigned To Location | select (disabled while loading) | "All Locations" + "Clinic name (code) - address city state" | `assignedToLocation` |
  Observed: the search field renders without a border and its placeholder is clipped; the location list is empty.
- **Data shown (table):**
  | Column | Content / format | Sort |
  |---|---|---|
  | Item | 📦 + item-definition name ("Unknown" if missing) + grey meta line "SKU: …", "SN: …", "Type: …" (each only if present) | – |
  | Total Quantity | bold number = `totalQuantity` ?? `quantity` ?? 0 | server `quantity` |
  | Status | pill with the *code* reworded: IN, TRANSFER, CONSUMED, LOST, BREAK, GIVEN, DONATE (not the friendly labels) | server `currentStatus` |
  | Assigned To User | "Full Name (email)" / raw id if unknown / "-" | – |
  | Assigned To Location | clinic label / raw id / "-" | – |
  | Transfers | count badge (blue on light blue) = `_count.transfers` | – |
  | Actions | 👁 View · ✏️ Edit · 🌳 View Hierarchy (only if transfers > 0) | – |
  Default order: `createdAt` desc (no visible column). Status pill colours: IN green, TRANSFER blue, CONSUMED grey,
  LOST red, BREAK amber, GIVEN indigo, DONATE purple.
- **Pagination** (only when more than one page): "← Previous" (disabled on page 1) · "Page X of Y (N total)" ·
  "Next →" (disabled on last page) · page size select "10 / 25 / 50 / 100 per page" (default 25; change → page 1).
- **Actions:** "+ Add Trackable Item" / empty-state "Add Trackable Item" → form (create); ✏️ → form (edit);
  👁 → details; 🌳 → Transfer hierarchy; "↻ Refresh" → reload list + stats; "Clear Filters". No delete in the UI.
- **States:** "Loading trackable items..." (spinner); "⚠ Failed to load trackable items." (observed, all roles);
  empty 📦 "No Trackable Items found" / "Get started by adding a new trackable item." + "Add Trackable Item" (shown even
  when filters are active — no filter-aware wording here); KPI row hidden when stats fail.
- **API:** `GET /trackable-item?page&limit&sortBy&sortOrder&include=itemDefinition[&search][&itemDefinitionId]
  [&currentStatus][&assignedToUser][&assignedToLocation]` → `{ data[], pagination{ total } }`;
  `GET /trackable-item/stats`; `GET /item-definition?limit=100`; `GET /apis/v1/users?page=1&per_page=1000`;
  `GET <location>/api/locations/clinics/all`.
- **Rules:** user/location names resolved client-side from the loaded option lists (raw UUID shown when missing).
- **UX notes:** status wording differs between this table ("BREAK") and the filter ("Broken"); 1000-entry native
  selects that print staff e-mails; no columns for SKU/serial/expiry as first-class data; no bulk actions; no
  stock-level/threshold indication; no "consume" or "return" shortcuts — everything goes through the generic transfer
  form.
- **Kit mapping:** `pageHeader` · **NEW `statTile`** row · `filters` with `searchBar`-style field and `combobox`
  pickers · `dataTable` (status column, row actions, conditional action) · `status` · `pagination` · `emptyState` ·
  `banner` (NEW).

### Trackable item form (`app-trackable-item-form`) — dialog
- **Entry:** "+ Add Trackable Item" (create) or row ✏️ (edit). Loads item definitions on open
  (`GET /item-definition?limit=100`); user and location options come from the list page.
- **Fields:**
  | Label | Control | Req | Validation + exact message | Options / format | Default | Shown / enabled when |
  |---|---|---|---|---|---|---|
  | Item Definition * | select ("Select Item Definition"; "Loading..." while loading) | yes | submit: "Please select an item definition" | "<name> (<type>)" | none | disabled while loading; **editable in edit mode** |
  | Quantity * | number, min 1 (HTML only) | yes | none client-side | integer | 1 | always |
  | SKU | text, placeholder like `ORG-LPT-001` (org prefix-type-sequence) | no | – | – | "" | always |
  | Serial Number | text, no placeholder | no | – | – | "" | always |
  | Assigned To User | select ("Unassigned"; "Loading users..." while loading) | no | – | "Full Name (email)" (1000 users) | Unassigned | disabled + greyed when the item has transfer history |
  | Assigned To Location | select ("Unassigned"; "Loading locations...") | no | – | active clinics "Name (code) - address city state" | Unassigned | same lock |
  Lock note (edit, ≥1 transfer): label suffix "(Cannot edit - transfer history exists)" and tooltip "Cannot edit
  assignment when transfer history exists. Use the transfer feature instead." *(from code)*. Observed: Quantity accepts
  a typed 0 (min 1 not enforced); the user select holds 1001 options (Unassigned + 1000 users); the location select
  holds only "Unassigned" (location host down).
- **Actions:** "💾 Save" → `POST /trackable-item` (create) / `PATCH /trackable-item/:id` (edit) with
  `{ itemDefinitionId, quantity, sku?, serialNo?, assignedToUser?, assignedToLocation?, assignedDate? }`; while saving
  the button reads "⏳ Creating..." / "⏳ Updating..."; success "✓ Trackable Item created successfully!" / "… updated
  successfully!" → close after 1 s → list and KPIs reload. "Cancel" (grey) / × / backdrop close. *(from code; not
  submitted.)*
- **Rules (from code):** create: blank assignment fields are omitted; edit without history: blank → `null` (unassign);
  edit with history: assignment fields are stripped from the payload. A server error "property X should not exist" is
  rewritten as "<X> is not allowed for this item type. Please remove it and try again." — i.e. the server rejects some
  fields depending on the definition's tracking mode (presumably serial number for Quantity Based, or quantity ≠ 1 for
  Single Item — *inferred*); other errors → message or "Failed to save trackable item". The client itself does not
  adapt the form to the tracking mode.
- **UX notes:** Save shows only an emoji while saving; user picker is an unsearchable native select; nothing records
  *where the stock came from* (supplier, PO, received date, lot, expiry).
- **Kit mapping:** `dialog` + `field` + `counter` (quantity) + `combobox` (definition, user, location) + `banner` (NEW).

### Trackable item details (`app-trackable-item-view`) — dialog
- **Layout:** h2 "Trackable Item Details" → "Item Information": Item Definition (or "Unknown"), Type ("-"), Brand ("-"),
  Quantity (`totalQuantity` ?? `quantity` ?? 0), SKU (if any), Serial Number (if any), Status (pill, code wording) →
  "Assignment Information": Assigned To User, Assigned To Location, Assigned Date (medium date-time, if any), Transfer
  Count → "Metadata": Created At (clinic tz), Updated At (browser tz) → "Close".
- **Kit mapping:** `dialog` + `facts` + `status`.

### Transfer hierarchy (`app-transfer-hierarchy-view` + recursive `app-hierarchy-node`) — dialog
- **Entry:** row 🌳 on the trackable list (only when `_count.transfers > 0`).
- **Layout:** header (h2 "Transfer Hierarchy"; subtitle "<item name or 'Unknown Item'> (SN: <serial>)"; ×) → body:
  loading / error / empty / tree.
- **Tree (from code):** root transfers at level 0; each child indented 24 px per level. A node is a white card:
  - header: icon ↓ (has children) or → (leaf below level 0) · status pill (IN green, TRANSFER blue, anything else grey;
    code wording) · "**<receiver>** received <qty>" (receiver = To User, else To Location);
  - quantities: parent nodes show "Transferred Out: n" (orange, when > 0, = quantity − remaining) and "Remaining: n"
    (green, when > 0); leaf nodes with a To User show "Current Quantity: n" (= remaining ?? quantity);
  - meta lines: "From User: …", "From Location: …", "To User: …", "To Location: …" (each if set), "Date: <medium
    date-time>", "Note: …" (if any);
  - children rendered below, recursively. No expand/collapse, no actions on nodes.
- **States:** "Loading hierarchy..." (spinner); error box: title "Error loading hierarchy", the message, and the
  developer hint "Make sure the inventory service is running on port 3003 and the endpoint is accessible."; fallback
  message "Failed to load hierarchy. Please ensure the backend service is running and the endpoint is correct."; empty
  "No transfer hierarchy found for this item."
- **API:** `GET /transfer-item/hierarchy/:trackableItemId` → array of root nodes `{ id, status, quantity,
  remainingQuantity, fromUser, fromLocation, toUser, toLocation, transferDate, note, children[] }`.
- **UX notes:** developer-facing error text; no "transfer from this node" action although the list has Quick Transfer;
  no current-holder summary; deep trees will overflow horizontally.
- **Kit mapping:** `dialog` + **NEW: `custodyTree`** (generic `treeView`) + `status`.

## Transfer list (`app-transfer-item-list`)
- **Route / entry:** `/dashboard/inventory/transfer-items`; pill "Transfers".
- **Roles:** all four; identical (observed SA, RC).
- **Purpose:** the movement journal — every hand-over / status change.
- **Layout:** header (h2 "Transfer Item Management", lead "Manage transfers and inventory movements"; "+ Create
  Transfer", "↻ Refresh") → filter panel (8 filters in a 5-column grid + "Clear Filters") → banner → table with
  pagination / empty state.
- **Filters (server-side, immediate):**
  | Label | Control | Options / hint | Param |
  |---|---|---|---|
  | Trackable Item | select | "All Items" + "<name> (<brand>) - <type> SKU: … SN: …" (first 100 items) | `trackableItemId` |
  | Status | select | "All Statuses" + the 7 friendly labels | `status` |
  | From User (N) | select (disabled while loading) | "All Users" + users; hints "Loading users..." / "No users available" | `fromUser` |
  | To User (N) | select | "All Users" + users | `toUser` |
  | From Location (N) | select | "All Locations" + clinics; hints "Loading locations..." / "No locations available" (observed) | `fromLocation` |
  | To Location (N) | select | "All Locations" + clinics | `toLocation` |
  | Date From | date (browser-locale format, e.g. dd/mm/yyyy) | – | `dateFrom` |
  | Date To | date | – | `dateTo` |
  (N) = number of loaded options; observed "From User (1000)", "From Location (0)".
- **Data shown (table):**
  | Column | Content / format | Sort |
  |---|---|---|
  | Trackable Item | ↔ + item-definition name ("Unknown Item") + meta "SKU: …", "SN: …", "Qty: n" (when the item's qty > 1), "Type: …" | client, **current page only** |
  | Quantity (Remaining) | one number: `remainingQuantity` ?? `quantity` ?? "-" | server `quantity` |
  | Status | pill with the friendly label (In Stock, In Transit, Consumed, Lost, Broken, Given Away, Donated) | server `status` |
  | From User / To User | "Full Name (email)" / raw id / "-" | – |
  | From Location / To Location | clinic label / raw id / "-" | – |
  | Transfer Date | short date-time | server, default desc |
  | Actions | 👁 View · ✏️ Edit · ↔ Quick Transfer (blue) | – |
  Same pagination bar as the trackable list (default 25).
- **Actions:** "+ Create Transfer" / empty-state "Create Transfer" → Transfer form (create; blank). ✏️ → form (edit).
  👁 → details. ↔ → Transfer form prefilled as a **child transfer** (see Quick transfer). Refresh, Clear Filters.
- **States:** "Loading transfers..."; "⚠ Failed to load transfers." (observed); empty ↔ "No Transfer Items found" /
  "Get started by creating a new transfer." + "Create Transfer".
- **API:** `GET /transfer-item?page&limit&sortBy&sortOrder[&status][&trackableItemId][&fromUser][&toUser]
  [&fromLocation][&toLocation][&dateFrom][&dateTo]`; options: `GET /trackable-item?limit=100&include=itemDefinition`,
  users, clinics.
- **UX notes:** header "Quantity (Remaining)" shows a single number (ambiguous); item-column sort silently sorts only
  the visible page and never shows its arrow; a `search` field exists in code but not on screen; 8 filters always
  expanded; date inputs in browser locale while table dates are US format.
- **Kit mapping:** `pageHeader` · `filters` (with `calendar` range for dates, `combobox` pickers) · `dataTable` ·
  `status` · `pagination` · `emptyState` · `banner` (NEW).

### Transfer form (`app-transfer-item-form`) — dialog (create / edit / quick transfer)
- **Entry:** "+ Create Transfer" (blank), row ✏️ (edit), row ↔ (quick transfer = create with defaults). *Not opened
  live:* the guard swallows clicks on buttons containing the word "transfer"; everything below is *(from code)*.
- **Layout:** header (h2 "Create Transfer" / "Edit Transfer", ×) → alerts → rows: [From User | Trackable Item] →
  Quantity → [Status | Transfer Date] → To User → [From Location | To Location] → Note → footer (Cancel, "💾 Save").
- **Fields:**
  | Label | Control | Req | Validation / behaviour | Options | Default | Enabled when |
  |---|---|---|---|---|---|---|
  | From User | select "Select User (optional)" ("Loading users...") + hint "Select a user to load items assigned to them" | no | on change: clears Trackable Item and reloads the item list from that user | users | "" (or prefill) | disabled in edit and while users load |
  | Trackable Item * | search box "Search items..." (shown once items are loaded; filters by name, SKU, serial, type, brand) + select "Select Trackable Item" ("Loading trackable items...") | yes | submit: "Please select a trackable item"; hint when list empty: "No trackable items found for this user." / "No trackable items available." | "<name> • SKU: … • SN: …" | "" (or prefill) | disabled in edit, while loading, or when the list is empty |
  | Quantity * | number, min 1 (HTML only) + hint "Available quantity: n" once an item is chosen | yes | **no check against available quantity** | – | 1 (quick transfer: the source transfer's quantity) | always |
  | Status * | select | yes | – | In Stock, In Transit, Consumed, Lost, Broken, Given Away, Donated | In Transit | always |
  | Transfer Date * | date | yes | – | – | today, computed in UTC | always |
  | To User | select "Select User (optional)" | no | – | users | "" | disabled while users load |
  | From Location | select "Select Location (optional)" | no | – | clinics | "" (quick: source's To/From Location) | disabled while loading |
  | To Location | select "Select Location (optional)" | no | – | clinics | "" | disabled while loading |
  | Note | textarea 3 rows, "Additional notes about this transfer" | no | – | – | "" | always |
- **Item list source *(from code)*:** with a From User → `GET /trackable-item/by-user/:userId` (everything that user
  holds, any status); without → `GET /trackable-item?limit=100&include=itemDefinition` minus items whose status is
  Consumed, Lost, Broken, Given Away or Donated (so only In Stock / In Transit items, first 100 only).
- **Actions:** "💾 Save" → `POST /transfer-item` / `PATCH /transfer-item/:id` with `{ trackableItemId, quantity,
  status, fromUser?, fromLocation?, toUser?, toLocation?, note?, transferDate (ISO date-time from the picked date),
  parentTransferId? }` (blank strings removed); "⏳ Creating..." / "⏳ Updating..."; success "✓ Transfer created
  successfully!" / "✓ Transfer updated successfully!" → close after 1 s → list reloads; error → server message or
  "Failed to save transfer item". Cancel / × / backdrop / outside click handling for the (unused) item overlay.
- **Quick transfer (row ↔) defaults:** same trackable item; quantity = the row's original quantity (not its remaining
  quantity); status In Transit; From User = the row's To User (else its From User); From Location = the row's To
  Location (else From Location); `parentTransferId` = the row's id; date = today. The child appears under its parent in
  the hierarchy.
- **Rules / gaps (from code):** no requirement to pick any destination (a transfer with neither To User nor To
  Location is accepted client-side); From = To not prevented; quantity may exceed what is available; status may be any
  of the 7 values (so "transfer" is also the only way to mark an item consumed / lost / broken / given / donated, and to
  "receive" it as In Stock); edit can change status, quantity, date, destination and note of a historical record (no
  audit trail visible); no approval step, no acknowledgement by the receiver.
- **UX notes:** one generic form for six different intents (issue, return, receive, consume, write-off, donate) — the
  redesign should split these into task-specific flows (see Reusable elements → transfer wizard); default date can be
  tomorrow in US evenings (UTC "today") and the stored midnight-UTC value displays as the previous day in US time zones.
- **Kit mapping:** **NEW: `transferWizard`** (built from `steps`, `combobox`, `counter`, `calendar`, `field`) inside
  `dialog`; `banner` (NEW).

### Transfer details (`app-transfer-item-view`) — dialog
- **Layout:** h2 "Transfer Details" → "Item Information": Trackable Item (name or "Unknown Item" + "SKU: …" / "SN: …"),
  Quantity, Remaining Quantity (remaining ?? quantity ?? "-"), Status (friendly-label pill) → "Transfer Information":
  From User, To User, From Location, To Location, Transfer Date (medium), Parent Transfer ID (raw UUID, if any) →
  "Notes" (if any) → "Metadata": Created At (clinic tz), Updated At (browser tz) → "Close".
- **UX notes:** parent shown as a raw id, not a link to the parent transfer.
- **Kit mapping:** `dialog` + `facts` + `status`.

## User inventory distribution (`app-user-inventory`)
- **Route / entry:** `/dashboard/inventory/user-stats`; pill "User Inventory". Mounted only here (the selector is used
  nowhere else) *(from code)*.
- **Roles:** all four; identical.
- **Purpose:** who holds how much.
- **Layout:** h2 "User Inventory Distribution" → info / error banner → grid of user cards → "Unassigned Items (n)"
  section.
- **Data shown (computed in the browser from `GET /trackable-item?limit=500`):**
  - one card per user that has items assigned: user label (bold), "<sum of quantities> items", "Locations: <comma list
    of location labels>" or "Unspecified"; cards sorted by total, high to low;
  - "Unassigned Items (n)": bullet list "<item name or 'Item'> — <qty> units", or "No unassigned inventory items 🎉".
- **States:** "Loading user inventory data…" (grey info banner); error "Failed to load user inventory statistics."
  (observed). *Observed defect:* the error banner and "Unassigned Items (0) — No unassigned inventory items 🎉" show
  together when the load fails.
- **Rules (from code):** only the first 500 trackable items are counted; consumed / lost / broken / given / donated
  quantities still count toward a user; an item assigned to a location but to no user is listed as "Unassigned" (unlike
  the Overview, where a location counts as assigned); the list is requested without `include=itemDefinition`, so item
  names fall back to "Item" unless the server embeds them.
- **UX notes:** no per-user drill-down (which items?), no search, no location view (the service has an unused
  `GET /trackable-item/by-location/:id`), no hubs.
- **Kit mapping:** `card` grid (person + count + meta) · `avatar` (NEW use) · `emptyState` · `banner` (NEW).

## "Admin Dashboard" phone drawer (`app-sidebar`) — entry point
- **Entry:** the top toolbar's ☰ button; the drawer (`mat-sidenav`, over mode, closed by default) is hidden at ≥768 px
  (`md:hidden`), so on desktop ☰ does nothing visible *(from code)*. It exists only in the **top-bar** navigation layout:
  users on the **vertical rail** layout (the SA test user) have no ☰ at all, so they can never open it *(observed at
  390 px: RC gets ☰ → drawer 260 px wide; SA has a 72 px rail and no toolbar)*.
- **Content:** title "Admin Dashboard" (hidden under the toolbar at phone width); list items with icons: "Doctor
  Calendar" (`event` → `/dashboard/schedule`), "Inventory" (`inventory_2` → `/dashboard/inventory`). No permission
  filtering *(from code + observed)*.
- **UX notes:** a leftover from an earlier navigation; the only clickable path to Inventory; label "Doctor Calendar"
  differs from the main nav's "Appointments"; on phones this two-link drawer is the whole hamburger menu.
- **Kit mapping:** `siteHeader` phone drawer.

## Module-wide rules and calculations *(from code unless marked)*

1. **Vocabularies (one constant each, reused everywhere):**
   - Status: `IN` "In Stock" · `TRANSFER` "In Transit" · `OUT_CONSUMED` "Consumed" · `OUT_LOST` "Lost" · `OUT_BREAK`
     "Broken" · `OUT_GIVEN` "Given Away" · `OUT_DONATE` "Donated". Pill colours: green, blue, grey, red, amber, indigo,
     purple. Two renderings coexist: friendly labels (filters, transfer list/details/form) and code-derived words
     (trackable list/details, hierarchy: "IN", "TRANSFER", "CONSUMED", "LOST", "BREAK", "GIVEN", "DONATE"). The
     hierarchy colours only IN (green) and TRANSFER (blue); everything else grey. "Out of circulation" = any `OUT_*`.
   - Classification: `HIGH` "High Priority" (red) · `MEDIUM` "Medium Priority" (amber, default) · `LOW` "Low Priority"
     (green). No behaviour depends on it.
   - Tracking mode: `QUANTITY` "Quantity Based" (default) · `SINGLE` "Single Item".
2. **People and places.** User options = `GET /apis/v1/users?page=1&per_page=1000`: the environment has **1295** users,
   so 295 are silently missing from every user picker/filter and their ids render raw in tables; inactive users are
   included; label "Full Name (email)" → e-mail → id *(observed counts)*. Location options = active clinics from the
   location host, label "Name (code) - address city state" (city may be a string or an object; the name map used by
   table cells does not unwrap the object, so a city object would print as text garbage). Hubs are never offered.
3. **Option loading cost.** The shared options loader re-fetches users + clinics on every call: each list page, each
   details dialog, and **every node of the hierarchy tree** (each `app-hierarchy-node` loads them again on init) —
   a 20-node tree triggers 20 × (1000-user + clinic) requests.
4. **Totals.** Count = array length, else `pagination.total`, else `meta.total`, else `data.length`. Overview and User
   Inventory aggregate only the first 500 trackable items; category/definition lists and transfer-form pickers only the
   first 100 rows.
5. **Assigned vs unassigned.** Overview: assigned = has a user **or** a location. User Inventory: assigned = has a user
   (location-only items are listed as "Unassigned"). Out-of-circulation quantities still count toward a user.
6. **Assignment lock.** A trackable item's holder can be set directly only while it has no transfers; afterwards only a
   transfer can move it (fields disabled + stripped from the payload).
7. **Picker eligibility.** The transfer form offers only In Stock / In Transit items unless a From User is chosen (then
   everything that user holds, any status). Nothing checks that the chosen quantity is available, that a destination is
   set, or that source ≠ destination.
8. **Custody tree.** A transfer may point to a parent transfer; "Quick Transfer" creates the child with
   From = parent's To. Each node carries `quantity` and `remainingQuantity`; transferred-out = quantity − remaining
   (server-maintained, *inferred*).
9. **Dates.** `createdAt` renders in the clinic time zone; `updatedAt`, `transferDate`, `assignedDate` in the browser
   zone. Lists use short format (`10/28/26, 3:04 PM`), dialogs medium (`Oct 28, 2026, 3:04:05 PM`). A transfer date is
   picked as a day and sent as midnight UTC (shows as the previous evening in US zones); the default "today" is the UTC
   day (tomorrow during US evenings).
10. **Saves.** Submit-time validation only (first failing rule, red alert inside the dialog); success = green alert,
    1-second pause, auto-close, list reload (no toast, no optimistic update). Empty strings are stripped from payloads.
11. **Deletes.** Only categories and item definitions, via `window.confirm`; no soft delete, no undo, no reference check
    on the client. Trackable items and transfers cannot be deleted from the UI.
12. **Search / sort / paging.** Categories and definitions: client-side over ≤100 rows. Trackable items: server-side
    search + filters, sort by quantity/status, default newest first. Transfers: server-side filters, sort by
    quantity/status/date (item sort is client-side on the current page). Page sizes 10/25/50/100 (default 25).
    Every filter change fires a request immediately (no debounce, no "Apply").
13. **Security.** No client permission checks; the access endpoint is informational; all writes would hit the
    inventory host with the user's bearer token and selected clinic header. Scoping by hub/clinic (the two
    `INVENTORY_ACCESS_ADMINISTERED_*` permissions) is presumably enforced there *(inferred)*.

**Gaps for a clinic stock room (not in the reference app at all):** units of measure and pack sizes; lot/batch numbers
and **expiry dates** (only SKU + serial exist); par / reorder levels and low-stock alerts; receiving against a supplier
or purchase order; stock counts / adjustments with reasons; consumption linked to a patient encounter, service,
specimen kit or vaccine administration; issuing a device (e.g. an RPM device) to a patient and getting it back;
approvals or receiver acknowledgement for transfers; an audit trail of edits; CSV export / print / barcode labels.

## Flows

### 1. Catalogue to custody (end to end)
```mermaid
flowchart LR
  A["Categories: create category (name, classification)"] --> B["Item definitions: create definition (type, category, tracking mode, price)"]
  B --> C["Trackable items: add stock record (definition, quantity or serial, optional first holder)"]
  C --> D{"Has transfers?"}
  D -->|"no"| E["Edit holder directly in the item form"]
  D -->|"yes"| F["Holder changes only through transfers"]
  C --> G["Transfers: create (issue / pass on / receive / consume / write off)"]
  G --> H["Quick Transfer from a transfer row creates a child transfer"]
  H --> I["Transfer hierarchy dialog shows the custody tree"]
  G --> J["Overview tiles and User Inventory roll-ups"]
```

### 2. Access and scoping
```mermaid
flowchart TD
  U["Staff user opens /dashboard/inventory (URL or phone drawer)"] --> G{"Route guard: staff session?"}
  G -->|"no"| L["Redirect to login (patient-portal flag)"]
  G -->|"yes"| S["Shell: GET /apis/v1/inventory-assignments/my-access"]
  S -->|"200"| C["Chip: ACCESS LEVEL Super Admin or Scoped Access"]
  S -->|"error (404 today)"| R["Red alert: Unable to load inventory access..."]
  C --> P["Child page calls the inventory host (server scopes by hub/clinic, inferred)"]
  R --> P
  P -->|"host unreachable (today)"| E["Page error banner + empty state"]
```

### 3. Trackable item — `currentStatus` state machine
```mermaid
stateDiagram-v2
  [*] --> IN : Add Trackable Item (server default, inferred)
  IN --> TRANSFER : transfer saved with status In Transit (default)
  TRANSFER --> TRANSFER : quick transfer onward (child transfer)
  TRANSFER --> IN : transfer or edit with status In Stock (receive, inferred)
  IN --> Out_of_circulation : transfer with an Out status
  TRANSFER --> Out_of_circulation : transfer with an Out status
  state Out_of_circulation {
    OUT_CONSUMED
    OUT_LOST
    OUT_BREAK
    OUT_GIVEN
    OUT_DONATE
  }
  Out_of_circulation --> [*]
  note right of Out_of_circulation
    Hidden from the transfer item picker
    unless picked through From User.
    No reactivation path in the UI.
    Any user may trigger any transition
    (no client permission, no approval).
  end note
```

### 4. Trackable item — holder (assignment) state machine
```mermaid
stateDiagram-v2
  state "Holder set by transfers only" as Locked
  [*] --> Unassigned : created without holder
  [*] --> Held : created with user and/or location
  Unassigned --> Held : edit item (only while transfer count = 0)
  Held --> Unassigned : edit item, clear both (only while transfer count = 0)
  Unassigned --> Locked : first transfer saved
  Held --> Locked : first transfer saved
  Locked --> Locked : each transfer moves the holder to its To user / To location (inferred)
```

### 5. Transfer record lifecycle
```mermaid
stateDiagram-v2
  [*] --> Open : Create Transfer / Quick Transfer (status default In Transit, remaining = quantity)
  Open --> Partly_passed_on : child transfer takes part of the quantity (remaining goes down, inferred)
  Partly_passed_on --> Fully_passed_on : children take the rest (remaining = 0)
  Open --> Open : Edit (status, quantity, date, destination, note all editable)
  Partly_passed_on --> Partly_passed_on : Edit
  Fully_passed_on --> Fully_passed_on : Edit
  note right of Open
    Status values are the same seven as the item.
    No delete, cancel, approve or receive action exists.
    Edit cannot change the item or From User.
  end note
```

### 6. Transfer form logic
```mermaid
flowchart TD
  A["Open Create Transfer (blank) or Quick Transfer (prefilled, parent set)"] --> B{"From User chosen?"}
  B -->|"yes"| C["GET /trackable-item/by-user/:userId (all statuses)"]
  B -->|"no"| D["GET /trackable-item?limit=100 then drop Out-of-circulation items"]
  C --> E["Search box filters the item select; hint Available quantity n"]
  D --> E
  E --> F["Quantity (min 1, not checked against available), Status (default In Transit), Transfer Date (default UTC today)"]
  F --> G["Optional: To User, From Location, To Location, Note"]
  G --> H{"Item selected?"}
  H -->|"no"| X["Alert: Please select a trackable item"]
  H -->|"yes"| I["POST /transfer-item (PATCH in edit)"]
  I -->|"ok"| J["Alert: Transfer created successfully! then close after 1 s and reload list"]
  I -->|"error"| K["Alert: server message or Failed to save transfer item"]
```

### 7. Custody tree example (quick transfers)
```mermaid
flowchart LR
  S["Trackable item: lot of 10, In Stock"] -->|"T1: 10 to User A, In Transit"| A["T1 qty 10, remaining 3"]
  A -->|"T2 parent T1: 4 to User B"| B["T2 qty 4, remaining 0"]
  A -->|"T3 parent T1: 3 to Clinic X"| C["T3 qty 3, remaining 3"]
  B -->|"T4 parent T2: 4, Consumed"| D["T4 qty 4, Consumed"]
```

### 8. Delete (categories and item definitions)
```mermaid
flowchart TD
  A["Row trash icon"] --> B{"Browser confirm: Are you sure you want to delete ... This action cannot be undone."}
  B -->|"Cancel"| Z["Nothing happens"]
  B -->|"OK"| C["DELETE /category/:id or /item-definition/:id"]
  C -->|"ok"| D["Reload list"]
  C -->|"error"| E["Banner: server message or Failed to delete category / item definition"]
```

## Entities

Shapes are from forms, templates and service code; no live response could be seen (inventory host unreachable).

**Category** (inventory host `/category`)
| Field | Type | Required | Enum / format | Relation |
|---|---|---|---|---|
| id | string (id) | – | – | – |
| name | string | yes (trimmed non-empty) | – | – |
| description | string | no | – | – |
| classification | enum | yes | HIGH, MEDIUM (default), LOW | – |
| createdAt, updatedAt | datetime | server | – | – |

**ItemDefinition** (`/item-definition`, `include=category`)
| Field | Type | Required | Enum / format | Relation |
|---|---|---|---|---|
| id | string | – | – | – |
| name | string | yes | – | – |
| type | string (free text) | yes | e.g. "Medical Device" | – |
| brand | string | no | – | – |
| categoryId | string | yes | – | → Category (`category { name }` when included) |
| description | string | no | – | – |
| classification | enum | yes | HIGH, MEDIUM, LOW | – |
| trackingMode | enum | yes | QUANTITY (default), SINGLE | – |
| owner | string (free text) | no | e.g. a clinic name | – |
| supplier | string (free text) | no | – | – |
| price | decimal | no | ≥0 intended, 2 dp, shown with "$" | – |
| createdAt, updatedAt | datetime | server | – | – |

**TrackableItem** (`/trackable-item`, `include=itemDefinition`)
| Field | Type | Required | Enum / format | Relation |
|---|---|---|---|---|
| id | string | – | – | – |
| itemDefinitionId | string | yes | – | → ItemDefinition (`itemDefinition { name, type, brand }`) |
| quantity | integer | yes | ≥1 intended, default 1 | – |
| totalQuantity | integer | server | shown in preference to `quantity` | – |
| sku | string | no | org-prefix-type-sequence style | – |
| serialNo | string | no | – | – |
| currentStatus | enum | server | IN, TRANSFER, OUT_CONSUMED, OUT_LOST, OUT_BREAK, OUT_GIVEN, OUT_DONATE | – |
| assignedToUser | string (user id) | no | – | → staff User (main API) |
| assignedToLocation | string (location id) | no | – | → clinic Location (location host) |
| assignedDate | datetime | server/edit | – | – |
| _count.transfers | integer | server | – | count of TransferItem |
| createdAt, updatedAt | datetime | server | – | – |

**TransferItem** (`/transfer-item`)
| Field | Type | Required | Enum / format | Relation |
|---|---|---|---|---|
| id | string | – | – | – |
| trackableItemId | string | yes | – | → TrackableItem (`trackableItem { sku, serialNo, quantity, itemDefinition { name, type } }`) |
| quantity | integer | yes | ≥1 intended | – |
| remainingQuantity | integer | server | ≤ quantity (inferred) | – |
| status | enum | yes | same 7 values; default TRANSFER | – |
| fromUser, toUser | string (user id) | no | – | → User |
| fromLocation, toLocation | string (location id) | no | – | → Location |
| transferDate | datetime | yes | sent as ISO midnight UTC | – |
| note | text | no | – | – |
| parentTransferId | string | no | – | → TransferItem (parent); children[] in hierarchy |
| createdAt, updatedAt | datetime | server | – | – |

**TransferHierarchyNode** (`/transfer-item/hierarchy/:trackableItemId`): TransferItem fields + `children: TransferHierarchyNode[]`.

**Stats** (`/trackable-item/stats`): Overview reads `inStock, inTransit, assigned, unassigned`; the trackable list reads
`total, inStatus, assigned, unassigned, inTransfer, outStatus` (one of the two is wrong or the endpoint returns both).

**InventoryAccess** (main API `/inventory-assignments/my-access`): `isSuperAdmin: boolean` (+ unknown scope fields);
`accessible-clinics` and `accessible-hubs` lists (unused). Related permissions: `INVENTORY_ACCESS_ADMINISTERED_HUBS`,
`INVENTORY_ACCESS_ADMINISTERED_CLINICS`; roles `INVENTORY_MANAGER`, `INVENTORY_ADMIN` (also `HUB_ADMIN`, `CLINIC_ADMIN`).

**Location** (location host `/api/locations/clinics/all`; also unused `/api/locations/organizational-locations[/all]`):
`id, name, code, address, city (string | { name }), state, isActive`.

**User option** (main API `/users`): `userId, firstName, lastName, fullName, email, isActive` (response `{ records[],
meta { total, count, per_page, page, pages } }`).

**UserInventoryStat** (computed in the browser): `user, count (sum of quantity), locations (set of location ids)`.

## Reusable elements

### NEW `treeView` (custody / hierarchy tree)
- **Purpose:** show a parent → children structure where each node is a small card: here the custody chain of a stock
  item; elsewhere org trees (hub → clinic → department), referral chains, order → result trees, escalation chains.
- **Key props:** `nodes` (roots) with `children`; `nodeKey`; `renderNode` slot or a node schema (`title`, `status`,
  `meta[]`, `figures[]` such as Transferred out / Remaining); `defaultExpanded` (depth or ids); `indent` (px);
  `actions(node)` (e.g. "Transfer from here", "Open"); `highlightPath(id)`; `onSelect`.
- **Variants:** cards (as here), compact rows, horizontal flow (left→right timeline of hand-overs).
- **States:** loading skeleton of 3 nodes; empty ("No transfer history yet" + a way forward); error with retry (never a
  developer hint); partially loaded / lazy children ("Load 5 more").
- **A11y:** WAI-ARIA tree (`role=tree/treeitem`, `aria-level`, `aria-expanded`), arrow-key navigation (←/→ collapse/
  expand, ↑/↓ move), Home/End, type-ahead; connector lines decorative; quantities announced with labels.
- **Rules:** names resolved once per tree (never per node); deep trees collapse beyond level 3 with a breadcrumb.

### NEW `stockLevel` (stock-level indicator)
- **Purpose:** one glance at how much of an item is where and whether it needs action — on hand vs par/reorder level,
  plus a breakdown by status (in stock / in transit / out of circulation) and expiry warnings.
- **Key props:** `onHand`, `inTransit`, `outOfCirculation`, `par`, `reorderAt`, `max`, `unit` ("units", "boxes of 10"),
  `expiringSoon` (count + earliest date), `size` (inline cell / card), `tone` derived (ok / low / out / over).
- **Variants:** inline bar for table cells (segmented `meter`), card with numbers and a sparkline of movements, badge
  only ("Low · 3 left").
- **States:** unknown (no par set), loading, zero ("Out of stock"), negative/inconsistent (flag for count).
- **A11y:** text equivalent ("12 of 40 units, low"), colour never the only cue (icon + word), `role=meter` with
  `aria-valuenow/min/max` for the bar.
- **Reuse:** inventory lists and item details; RPM device pools; vaccine and sample-kit stock; payment-device pool;
  any capacity indicator (slots left, beds).

### NEW `transferWizard` (guided stock movement)
- **Purpose:** replace the one generic transfer form with task-specific, validated moves: **Issue** (stock → person/
  place), **Pass on** (holder → holder), **Receive / Return** (→ stock), **Consume** (optionally against a patient,
  encounter or service), **Write off** (lost / broken, reason required), **Give away / Donate**.
- **Steps:** 1 Intent (choice cards) → 2 Item (combobox with availability, SKU/serial/lot/expiry hints; scan input) →
  3 Quantity (`counter` bounded by available; single-item locked to 1) → 4 From / To (pre-filled from the holder;
  user/location combobox; From ≠ To) → 5 Date, reason, note → 6 Review (before/after holder and quantities) → done
  (toast + "Transfer another").
- **Key props:** `intent`, `item` (prefill), `parentTransfer` (for pass-on), `allowedIntents` (by permission),
  `requiresApproval` (bool / threshold), `onComplete`.
- **States:** item unavailable (explain why: consumed, lost…), quantity exceeds available (inline error), approval
  pending, offline/failed save with retry, success.
- **A11y:** `steps` element with focus moved to each step heading; errors linked to fields (`aria-describedby`);
  everything keyboard-operable; review step readable as text.
- **Reuse:** RPM device issue/return, specimen kit hand-off, payment-device assignment, any custody hand-over.

### NEW pattern `crudTriple` (list / form / view)
- **Purpose:** the reference app rebuilds the same trio (list page + create/edit dialog + details dialog) for every
  entity, each with its own styles and wording. SOLACE should declare it once per entity.
- **Parts:** `dataTable` (columns from the entity, status column via `status`, row click → view, row menu → edit /
  duplicate / archive / delete), `filters` (search + enums + relations, URL-synced, debounced), `pagination`,
  `emptyState` (filter-aware: "No results for these filters — Clear filters" vs "Nothing yet — Create …"), form in a
  `dialog` side sheet built from `field`s (inline validation on blur, required markers, "Discard changes?" guard), view
  as `facts` with an "Edit" action and related lists (e.g. a definition's stock), delete via `dialog` confirm preset
  naming the record and its dependants.
- **States:** loading skeleton rows; error banner with retry (never together with the empty state); saving (button
  spinner, fields read-only); success toast; optimistic row update.
- **A11y:** dialog focus trap and Escape; table header sort buttons with `aria-sort`; row actions reachable by keyboard
  with labels (no emoji-only buttons).
- **Reuse:** every admin catalogue (categories, definitions, hubs, clinics, insurances, states, cities, services,
  payment devices, roles).

### NEW `statTile` (KPI tile row)
- **Purpose:** labelled numbers at the top of a page (Overview's 8 tiles, the trackable list's 6 cards).
- **Key props:** `label`, `value`, `unit`, `tone` (neutral/success/warning/danger/info), `icon` (lucide), `delta`
  (vs previous period), `href` / `filter` to drill down, `loading`.
- **Variants:** compact (inline row), card, with sparkline. **States:** loading shimmer, unavailable ("—" + tooltip
  reason) per tile instead of failing the whole row.
- **A11y:** label + value read as one phrase; tones paired with icons; drill-down tiles are links.
- **Reuse:** every dashboard; RPM; reports.

### NEW `banner` (inline alert)
- **Purpose:** page- or dialog-level messages (access problems, load errors, success inside a dialog).
- **Props:** `tone` (info/success/warning/error), `title`, `message`, `actions` (Retry, Learn more), `dismissible`,
  `live` (polite/assertive). **Rules:** one banner per cause; never stack an error banner with an empty state.
- **A11y:** `role=status` / `role=alert`; focusable action buttons.

### Kit elements used (no new element needed)
- `combobox` (professional tier) for every relation picker: users (name + role, e-mail only as hint, async search,
  no 1000-row cap), locations (hubs and clinics grouped), item definitions and trackable items (SKU/serial/lot hints,
  availability), recent picks.
- `status` with one inventory status map (label, tone, icon) used by every table, dialog and tree.
- `tabs` (pills, URL-synced) for the module's sub-pages; `pageHeader` with actions; `filters` (chips + sheet on
  phones); `calendar` (range) for date filters; `counter` for quantities; `field` (money for price, enums as selects);
  `facts` for details; `card` + `avatar` for the user-distribution grid; `pagination`; `emptyState`; `dialog`
  (modal, side sheet, confirm preset); `meter` (segmented) inside `stockLevel`.

## Leftover screens and unassigned components

Search method: every route in the app's route table (main bundle) was mapped to the lazy chunk it loads, and every one
of the 655 component selectors to the routes that can load it *(from code)*. All routes belong to some group; what is
left are screens that no route or menu exposes, screens hidden inside other pages, and cross-cutting widgets.

### Screen inventory (leftovers)
| Screen | Route / how to open | SA | RC | MA | HP | Kind | Likely owner |
|---|---|---|---|---|---|---|---|
| "Care You Can Trust" landing (`app-patient-action`) | `/dashboard/patient/action` (no menu link) | ✓ | ✓ | ✓ | ✓ | page | patients |
| Patient welcome screen (`app-patient-welcome-screen`) | **not routed** (orphan) | – | – | – | – | page (dead) | patients |
| `/profile` | redirects to `/dashboard/profile`, which does not exist → wildcard → login route | – | – | – | – | dead route | auth-shell |
| Settings "Visit Notes" panel (`soap-note-settings`) + Seed appointments dialog | **unreachable** (panel exists, no tab) | – | – | – | – | tab + dialog (dead) | settings-access |
| Other settings panels with no tab | **unreachable** (see table below) | – | – | – | – | tabs (dead) | settings-access / encounters-billing |
| Developer tools (`app-developer-tools`) | Settings → "Developer Tools" (local/dev builds only, then permission filter) | ? | ? | ? | ? | settings tab | settings-access |
| "Admin Dashboard" phone drawer (`app-sidebar`) | ☰ in the top bar below 768 px | ✓* | ✓ | ✓* | ✓* | drawer | auth-shell (documented above) |
\* only for users on the top-bar layout.

### "Care You Can Trust" landing (`app-patient-action`)
- **Route / entry:** `/dashboard/patient/action` (PatientModule child; staff guard only, no permission). No menu entry;
  reached by URL or by the orphan welcome screen's "Get Started" *(from code)*.
- **Layout:** centred hero: h1 "Care You Can Trust" → 2 px dark divider → paragraph "Your health is our priority. At our
  clinic, we offer personalized, high-quality care in a comfortable, respectful environment. Whether for a check-up or
  ongoing care, our dedicated team is here to support your wellness journey." → two large buttons: "Existing Patient"
  (outline, → `../existing`, the existing-patient search) and "New Patient" (solid, → `../form`, the registration form).
- **Purpose:** kiosk-style front-desk / self-registration entry point.
- **UX notes:** marketing copy inside the staff app; no back link; the "More" menu stays open over it in the first-pass
. **Kit:** `pageHeader` (centered banner) + `choice` cards.

### Patient welcome screen (`app-patient-welcome-screen`) — orphan
- Not referenced by any route or template *(from code)*. Content: "Welcome to <product name>" (product name in teal),
  lead "We leverage innovative technology to provide personalized, proactive, and convenient care that puts your health
  first.", button "Get Started" (→ `action`, i.e. the landing above) and a hero image on the right. Probably meant as
  the patient module's index or a patient-portal home.

### Settings panels that have a body but no tab (unreachable) *(from code)*
The settings page builds its tab list from a fixed array + permission filter; these bodies are in its template but
their names are never in the list, so no click, URL or `?tab=` value can show them:

| Panel name | Component | Also reachable elsewhere? | What it is |
|---|---|---|---|
| Roles | `role-table` | yes, `/dashboard/roles` | role list |
| Services | `services-table` | – | services list (variant) |
| Permission | `permission-table` | yes, `/dashboard/permissions` | permission list |
| Departments | `deparment-table` | yes, `/dashboard/departments` | departments |
| Emails | `email-settings` | **no** | "Emails History" — table "Communication History": From, To, Subject, Channel, Status (pill), Created At, Updated At; search, column filters, refresh; "No communication history found" |
| States | `state-table` | yes, `/dashboard/states` | states |
| Visit Notes | `soap-note-settings` | **no** | test-data seeding tool (below) |
| Service | `service-table` | yes, `/dashboard/service` | service catalogue |
| Service Cpt Code | `service-cpt-code-table` | **no** | service ↔ CPT links ("Add ServiceCptCode") |
| Service Instance | `service-instance-table` | yes (Services page) | services |
| Visit | `visit-table` | yes, `/dashboard/visits` | encounters |
| Invoice | `invoice-table` | **no** | invoices |
| Payment Record | `payment-record-table` | **no** | "Payment Records": Payment #, Encounter #, Service #, Service Name, Patient Name, MR Number, Amount, Payment Type, Payment Method, Reference No, Receipt No, Transaction Date, Created At, Notes; "Add PaymentRecord" |
| Invoice Item | `invoice-item-table` | **no** | invoice lines |

**Test-data seeding tool (`soap-note-settings` + `app-seed-appointments-dialog`).** Pick a doctor (searchable select
fed by `/doctors`) → if that doctor has no visit-note settings: "Seed Patients" (creates settings with
`isPatientsSeeded=true`, the server seeds patients) → then "Seed Appointments" opens a dialog: icon + title "Seed
Appointments", subtitle "Configure appointment generation options", three checkboxes — "Generate Random Appointment
States" ("Create appointments with varied statuses (New, Confirmed, Completed, etc.)"), "Generate Random Payment States"
("Assign different payment statuses to appointments"), "Generate Cash Amounts" ("Add random payment amounts to
appointments") — buttons "Cancel" / "Seed Appointments" → updates the settings (seeded count + 1, a 7-day window from
today, the options) so the server generates appointments. A third action bulk-runs pre-consult on a doctor's
appointments and shows a success/failure summary dialog. Dev-only tooling: SOLACE should keep seeding in a developer
console, never in the clinical UI.

### Developer tools (`app-developer-tools`) — settings tab, dev builds only *(from code)*
Header (construction icon) "Developer tools" + note "Only shown on local and development builds." One row:
"Diagnosis verification cache" — "Remembered name matches are replayed instantly instead of re-running the pipeline.
They survive prompt, stage and threshold changes, so clear them after tuning." + the current entry count; button
"Clear cache" (warn; disabled when empty or busy; "Clearing..." with spinner) → result dialog "Diagnosis cache cleared" /
"<n> cached diagnosis match(es) removed. The next verification will resolve every name from scratch." or "Error" /
"Could not clear the diagnosis verification cache."

### Unassigned / cross-cutting components
| Component | Where it mounts | What it does *(from code)* | Likely owner |
|---|---|---|---|
| `app-transfer-cell` | RPM AI dashboard table | **Not inventory.** Escalation hand-off cell: "<from actor> (<employee>) → <to actor> (<employee>)", ↑/↓ trend arrow by actor level (System < AI agent < Nurse < Provider < Emergency; up = red, down = green), "Assigned by" badge, relative time with exact-time tooltip; shows only the source label when both sides are the same actor type with no employee named | clinical-ops (RPM) |
| `app-partner-ehr-sync-panel` | Staff list, Clinics list, patient intake form | Partner-EHR sync chip: status dot + state ("Checking…", "Unavailable", "Synced", "Not linked"; long forms "Checking … sync status", "… status unavailable", "Linked to …", "Not linked to …"), details menu with ids/hints and "Refresh", "Sync with …" icon button when not linked → toast "Synced … successfully." / "… sync failed."; patients can only re-sync once linked | admin-org / patients |
| `app-sms-notification-blocked-dialog` | opened from send-SMS actions | "Error: SMS Notification blocked" — "Patient has not subscribed to SMS. Would you like to send via Email?" — "Cancel" / "Send via Email" (returns true → resend by e-mail) | patients / scheduling |
| `app-report-document-delete-dialog` | patient report documents | "Delete report document" + "Who will be notified" list + warning "This cannot be undone. Emails and SMS already sent cannot be recalled." — "Cancel" / "Delete" | dashboards-reports / patients |
| `app-email-status` | Status cell of the unreachable "Communication History" table (see `email-settings` above) | delivery-status pill: SENT green; WAITING / PENDING / PROCESSING grey; FAILED / SKIPPED red-toned; capitalised text — effectively dead | – |
| `app-provider-autocomplete` | PHR forms | provider picker | phr |
| ODH occupation / industry lookups | PHR social-history form fields "Occupation" and "Industry" (lookup dialog) | "Select Occupation" / "Search by occupation name or code" (`GET /odh-catalog/occupations`); "Select Industry" / "Search by industry name or code" (`GET /odh-catalog/industries`); stores the catalogue id; a "Place" text field follows | phr |
| `app-clinic-holidays` (+ `-form`, `-form-interface` drawer) | Settings → "Clinic Holidays" (super admin only) | clinic holiday list with clinic filter + create/edit drawer; API `/clinic-holidays` (list, paginated) and public `/public/clinics/:id/holidays` (used by booking) | settings-access / scheduling |
| `ai-model-table`, `app-ai-model-form`, `ai-model-analysis` | Settings → "AI Models", "AI Model Analysis" (super admin) | AI model registry: columns Alias, Provider, Vendor Model, Capabilities, Context Window, Obsolete ("No AI models found"); form: alias (required, letters/digits/`._-`, ≤128), provider (OPENAI, ANTHROPIC, GEMINI, VERTEX, DEEPSEEK, PERPLEXITY, GROQ, GROK), vendor model name (≤128), capabilities (text generation, structured output, vision, audio transcription, embedding, tool calling, streaming, reasoning, web search), context window, max output tokens, obsolete, config JSON ("Config must be a JSON object, e.g. { "temperature": 1 }" / "Config must be valid JSON") | settings-access |
| `app-ehi-export-settings` | Settings → "EHI Export" (`EXPORT_PATIENT_EHI` / `EXPORT_TENANT_EHI`) | "Export jobs" table: Scope, Patients ("All" for all-patient jobs), Status (+ failure message), Requested by, Requested, Archive expires; "No EHI exports have been requested."; a help link and a cancel action ("Cancellation requested." / "Failed to cancel the EHI export") | settings-access |
| `app-audit-logs`, `app-audit-query-panel`, `app-audit-log-detail-dialog` | Settings → "Audit Logs" (`AUDITTRACES_READ_RECORD`) | trace list + query tab + detail dialog | settings-access |
| `app-user-preference-defaults`, `app-user-ui-prefs-form`, `app-consult-layout-prefs-preview` | Settings → "User Preference Defaults" (super admin); avatar-menu preferences dialog | UI preference defaults and per-user preferences | auth-shell / settings-access |
| `app-session-expiry-warning` | app root | draggable card that docks to an edge and shrinks to a bubble: "Session ending soon" / "Your session is about to expire", m:ss countdown ring ("remaining"), "For your security you'll be signed out automatically when the timer ends. Save any work in progress.", "Log out" / "Continue working"; honours reduced motion | auth-shell |
| `app-version-update-banner`, `global-loader` | app root | "Please hard refresh your browser." + reload + ✕; global loading overlay | auth-shell |
| `app-worklist-shell`, `app-worklist-search` | ~15 list pages (hubs, insurances, staff, clinics, payment devices, reports, specimens, inbound fax, CPT pricing, patients…) | shared list-page frame: title, subtitle, selected clinic name (fallback "Clinic"), today's date ("Wed, Oct 28"), optional filter slot | shared (every list) |

### Routes the client does not permission-gate *(from code)*
Any signed-in staff user can open these by URL (the guard only checks for a staff session): `/dashboard/messages`,
`/dashboard/patient` (module root and `action`, `existing`, `create`, `form/:id`, `referral-source*`; `all` and
`merge` are gated), `/dashboard/inventory`, `/dashboard/visit-note-manual` (children gated), `/dashboard/user-settings`,
`/dashboard/notification-deliveries-v2`, `/dashboard/stats`, `/dashboard/video-calls`; `/dashboard/rpm-ai` and
`/dashboard/patient-report-review` have their own guards; `/actions/appointment/{cancel,reschedule,summary}` are public
e-mail links. Settings deep links `settings/<key>` (custom medications / custom lab tests) redirect to
`/dashboard/settings?tab=…`.

## Open questions

1. **No live inventory data.** The inventory and location hosts have no DNS record and `/inventory-assignments/my-access`
   is 404 in this environment, so no category, item, transfer, tree or KPI with data was seen; shapes and behaviour of
   filled tables come from code. Response shapes of `/trackable-item/stats`, `/transfer-item/hierarchy/:id` and
   `my-access` are inferred.
2. **Server rules unknown:** initial status of a new trackable item; whether a transfer updates the item's
   `currentStatus` and holder (and splits a lot when only part is moved); how `remainingQuantity` is maintained;
   which fields each tracking mode rejects ("property X should not exist"); delete constraints; whether `x-clinic-id`
   or the two `INVENTORY_ACCESS_ADMINISTERED_*` permissions scope the lists.
3. **Transfer dialog not opened live:** the guard swallows clicks on buttons containing "transfer" ("+ Create
   Transfer", "Quick Transfer"), so its layout is described from code only (same dialog markup as the others).
4. **Intended users:** none of the four test roles has `INVENTORY_MANAGER` / `INVENTORY_ADMIN`; whether the module is
   meant for hub/clinic admins only cannot be confirmed.
5. **Edit/view/delete/hierarchy dialogs** could not be opened (no rows) — described from code.
6. **Developer Tools tab** visibility for each role was not checked live (settings belongs to another group).

