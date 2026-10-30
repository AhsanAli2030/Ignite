# Module 02 — Attendance records

> Part of the TIDEMARK spec. Written from the reference app's source (web `components/attendance/**`,
> `lib/attendance/**`, API `modules/attendance/**`, `attendance-lock/attendance-write.gate.ts`, `base.schema.prisma`,
> design docs the main design doc (2026-07-19) §7 and `2026-07-20-p3a-time-log-coverage-design.md` §4) and a
> look-only browser exploration as an admin (`_attendance.json`, `_attendance__ix.txt`, shots `_attendance*.jpg`).
> Markers: *observed* = seen in the exploration, *(from code)* = read in source, *(inferred)* = deduced, not exercised.
> No real data is reproduced: people are invented (Maya, Omar), time zones are written as `Region/City`.

Related modules: the working-day calendar and the attendance lock (gate, lock screen, `/workplace-lock`) are in
[04-calendar-quality-lock](04-calendar-quality-lock.md); the ledger, leave and payouts that consume these records are in
[03-ledger-leave](03-ledger-leave.md); the roster fields that drive the rules below (time zone, committed hours, join
and confirmation dates) are edited in [05-people-expertise-settings](05-people-expertise-settings.md). The Time Log page
(another module) also writes office/home segments through the same API.

---

## Purpose & users

Attendance is the **raw record of when each person was at work**: one row per contiguous segment of a day
(office, home, break, holiday, or one of six leave kinds), with a check-in and check-out wall-clock time. Everything
downstream — worked vs required hours, overtime, leave balance, data quality, the attendance lock, time-log coverage
("logged ≤ attended") — is derived from these rows; nothing is stored as a total.

| Role | What they do here |
|---|---|
| **Employee** | Sees and edits **only their own** records; adds a single record or a quick-entry preset; cannot bulk-enter; cannot pick another person. Writes on "gap days" are refused while locked (Module 04). |
| **Admin** | Sees everyone; filters by employee; adds single / quick / **bulk** records for anyone; is **never** blocked by the lock (an admin filling the gap is the remedy). |

Entry points *(from code)*: sidebar Attendance module → "Attendance" (`/attendance`, both roles); the Attendance lock
page's "Fix times" link → `/attendance?employeeId=<id>` (pre-filters to that person).

---

## Screens

### S1. Attendance — `/attendance`

- **Route / role:** both roles; one page, role-adaptive *(from code)*. Wrapped in the write-lock gate
  (`WriteLockGate`) and a Suspense fallback (page skeleton with 4 card placeholders, no stats row).
- **Layout (top → bottom)** *observed (admin, light and dark)*:
  1. **Page header** — title "Attendance"; right: a two-button segmented switch **Records | By day** (icons list /
     calendar) and the primary **New ▾** split menu.
  2. **Filter toolbar** — small uppercase labels over each control: EMPLOYEE (admin only), TYPE, DATE RANGE (range
     button "Set range" + a gear icon, plus a refresh icon once a default range is saved), then an **Invalid only**
     toggle button and, when any filter is set, a ghost **× Clear** button.
  3. **KPI row** — four tiles (4 columns ≥ lg, 2 ≥ sm, 1 on phones), each: uppercase label, big value, hint, and a
     small viz (sparkline or bar).
  4. **Charts row** — two cards, 1.6 : 1 widths: "Worked hours by day" (columns) and "Type split" (donut + legend).
  5. **Table** — the DataTable with its own search box (top left) and a **Columns** picker (top right), the grid, and a
     pagination footer ("Rows per page" select, "Page n of N", prev/next).
  6. Dialogs: record dialog, quick entry, bulk entry (admin), delete confirm.

#### Filter toolbar

| Control | Who | Values / behaviour | Sent to API |
|---|---|---|---|
| Employee | admin | Searchable combobox: "All employees" + active roster (label = name, value = id), placeholder "Search employees…", empty "No employees found." Options fetched once, cached 5 min. | `employeeId` |
| Type | both | "All types" + the 10 types (labels in §Business rules) | `type` |
| Date range | both | Two-month range popover (Sunday-first grid, ‹ › paging) *observed*; button reads "Set range" when empty | `from`, `to` (`YYYY-MM-DD`, inclusive) |
| Default range (gear) | both | Popover: "Pick a start day of the month…" explanation, number input 1–31 (placeholder "e.g. 21"), **Save & apply** (disabled unless a whole number 1–31; Enter also saves), and **Clear default range** when one exists | sets `from`/`to` |
| Refresh (↻) | both, once a default exists | Jumps the range back to the current cycle; tooltip "Jump to this period's range (day D to the day before day D next month)" | `from`, `to` |
| Invalid only | both | Toggle (filled when on) | `invalidOnly=true` |
| × Clear | when filtered | Resets all filters to none (keeps the view and saved default) | — |

- **Persistence** *(from code)*: view (records/by day), filters and the saved cycle start day are stored **per signed-in
  user** in the app-wide view-prefs store; the table's search text is deliberately not stored. On load the fetch waits
  until prefs are restored (no unfiltered flash). A saved default range is **re-applied fresh on every visit** (it rolls
  with the month). A `?employeeId=` link overrides the stored employee once, after prefs load. Stored values are
  validated on read (unknown type or malformed date dropped).
- **Fetch:** `GET /attendance/records` with the filters and a fixed `limit=500`, page 1 — the page **never asks for
  page 2**; all KPIs, charts and the table work on these ≤ 500 rows client-side *(from code)*. With no range set this
  is "the newest 500 records" — *observed* the tiles showing exactly the cap and roughly a fortnight of days.

#### KPI tiles (computed client-side over the loaded rows)

| Tile | Value | Hint | Viz |
|---|---|---|---|
| RECORDS | number of loaded rows | "in view" | sparkline of record count per day |
| WORKED HOURS | Σ duration of OFFICE + HOME rows, as `Xh Ym` | "office + home" | sparkline of worked hours per day |
| DAYS | distinct dates among loaded rows | "with records" | progress bar against a **fixed max of 10** |
| INVALID | rows with an invalid reason; tone turns critical when > 0 | "need review" | progress bar invalid / records |

#### Charts

| Card | Content | Empty |
|---|---|---|
| Worked hours by day | One column per date (ascending) of office+home minutes; x labels are the day of month; tooltip "YYYY/MM/DD: Xh Ym". | Renders an empty chart *(inferred)* |
| Type split | Donut of four buckets (Office, Home, Break, Leave; zero buckets omitted) with the centre "Nh / WORKED" (worked minutes ÷ 60, rounded); legend rows "Label  value · pct%". | "No records." |

*Observed:* the donut legend prints the bucket values as **raw minutes** (a five- or six-digit integer) next to the
percentage, not as hours.

#### Records view — table columns

| Column | Who | Content | Sortable |
|---|---|---|---|
| Employee | admin | name (bold); "—" if the employee row no longer exists | yes |
| Date | both | `YYYY/MM/DD` | yes |
| Type | both | outlined badge in the bucket colour: office = info blue, home = success green, break/holiday = muted, any leave = attention | no |
| In → Out | both | `9:00 AM → 5:30 PM` (12-hour, the stored wall-clock) | no |
| Duration | both | `Xh Ym` (check-out − check-in, floored at 0) | no |
| Origin TZ | both | small muted IANA zone captured at write (e.g. `UTC`, `Region/City`) | no |
| (flag) | both | red "⚠ Invalid" with a tooltip carrying the reason; blank otherwise | no |
| (actions) | both | "⋯" row menu: **Edit**, **Delete** | — |

- Server order: date desc, check-in asc, id asc. Client page size 30 (choices 10/20/30/40/50).
- **Search box** placeholder "Search descriptions…", but it is the table's client-side global filter over the visible
  columns — the description (“Work done”) is not a column, so it is **not searched** *(from code)*.
- **Row actions and the lock:** for an employee who is locked, the "⋯" button is disabled on rows whose date is a gap
  day, with the tooltip "Locked — an admin fills this day." Rows on other days stay editable. Never disabled for admins.
- Empty table: "No results." Loading: table skeleton rows.

#### By day view

Aggregates the same loaded rows per **(employee, date)** into bucket totals.

| Column | Who | Content |
|---|---|---|
| Employee | admin | name |
| Date | both | raw `YYYY-MM-DD` (*observed*: a different date format from the Records view) |
| Office / Home / Break / Leave | both | `Xh Ym` right-aligned, "—" when zero |
| Worked | both | office + home, bold |

Sorted date desc, then employee name. Search placeholder "Search employee or date…". *Observed:* the Columns picker
lists the raw column id "EmployeeName" instead of the header label. Read-only — no row actions.

#### "New ▾" menu

| Item | Who | Opens |
|---|---|---|
| Single record | both | S1a in create mode |
| Quick entry | both | S1b |
| Bulk entry | admin | S1c |

The menu is never disabled by the lock: a new record does not know its day until the dialog, so a gap-day write is
refused by the API (423) and turned into the lock notice globally *(from code)*.

### S1a. Record dialog — "New attendance record" / "Edit record"

520 px dialog, two-column form. Description line: "Times are entered in the employee's local wall-clock."

| Field | Who | Control | Default (create) | Validation (client) |
|---|---|---|---|---|
| Employee | admin only (full width) | searchable combobox | the signed-in user's employee id | required — "Employee is required" |
| Date | both | date picker | today | required — "Date is required" |
| Type | both | select of 10 types | Office | required |
| Check-in | both | `time` input | 09:00 | required — "Required" |
| Check-out | both | `time` input | 17:30 | required — "Required" |
| Work done | both (full width) | 2-row textarea, placeholder "Short description…" | empty | optional; blank → saved as null |

- Edit mode pre-fills from the row (times read back as the stored wall-clock `HH:MM`).
- Footer: Cancel · **Save** ("Saving…" while busy). There is **no** client check that check-out is after check-in
  (comment cites the old "save and flag" rule), but the API now refuses it (see rules).
- Success toasts: "Record added" / "Record updated". Any failure: **"Could not save record"** — the API's specific
  message (overlap, logged > attended, lock) is not shown *(from code)*; a 423 additionally raises the lock notice.
- *(from code)* In edit mode an admin can change Employee, but the API **ignores `employeeId` on update** — the change
  is silently dropped.

### S1b. Quick entry

540 px dialog, "Quick entry" — "Pick a preset — it fills the day's records with default times."

- Fields: Employee (admin, combobox, default self) and Date (default today).
- **Preset cards** (2 × 2 selectable tiles, check mark + ring on the chosen one):

| Preset | Hint | Rows it creates (type, in → out, description) |
|---|---|---|
| Office day | "09:00–17:30 + lunch" | Office 09:00→17:30 "On-site"; Break 13:00→13:45 "Lunch" |
| Remote day | "09:00–17:30 + lunch" | Home 09:00→17:30 "Remote"; Break 13:00→13:45 "Lunch" |
| Half day | "Morning leave + afternoon" | Half-day leave 09:00→13:00 "Half day"; Office 13:30→17:30 "Afternoon" |
| Full leave | "Whole day" | Full leave 09:00→17:00 "Annual leave" |

- A "WILL CREATE" preview lists the chosen preset's rows (type badge, 12-hour range, description).
- Footer: Cancel · **Add records** (disabled until a preset and an employee are set; "Adding…" while busy).
- Writes **one POST per row, sequentially**; toast "Added N record(s)" or "Could not add records". No transaction: a
  failure on row 2 leaves row 1 saved.
- *(from code + inferred)* **Office day and Remote day cannot succeed as written**: the API refuses any overlap
  between same-day segments of *any* type, and the Break 13:00–13:45 lies inside the 09:00–17:30 segment created
  just before it → the office row is saved, the break is rejected with 409, the user sees "Could not add records".

### S1c. Bulk entry (admin)

820 px dialog, "Bulk entry" — "Add multiple attendance records at once. Empty rows are ignored."

- A grid with header labels EMPLOYEE · DATE · TYPE · IN · OUT · (remove). Starts with **3 blank rows**; each row:
  employee combobox, date picker (today), type select (Office), time in (09:00), time out (17:30), trash button
  (disabled when only one row is left). **+ Add row** below. No description column.
- A row is "ready" when employee, date, in and out are all set; the footer shows "N ready" and the submit button
  "Add N record(s)" ("Importing…" while busy), disabled at 0.
- One call `POST /attendance/records/bulk` with the ready rows. Success toast "Imported N records"; failure toast
  "Bulk import failed" (server message hidden).
- Server behaviour: all employee ids validated first (unknown → 404 "Employee … not found", nothing written); then
  every row checked in order against stored rows **and earlier rows of the same batch** for the same person and day;
  the first bad row fails the whole batch; then all rows are inserted in one transaction (all or nothing).

### S1d. Delete confirm

"Delete record" — "This attendance record will be permanently removed." Confirm **Delete**. Toasts "Record deleted" /
"Could not delete record". Hard delete; refused if it would leave the day with less attended than logged time.

### States (page)

| State | What shows |
|---|---|
| First load | Suspense skeleton (header + 4 card placeholders); then table skeleton while records load |
| No records | Tiles 0 / 0m / 0 / 0, empty column chart, donut card "No records.", table "No results." |
| Filtered | "× Clear" visible; KPIs and charts follow the filter (they summarise loaded rows) |
| Locked employee | full-page lock notice once per streak, then a banner over the page; gap-day row menus disabled (Module 04) |
| API 423 on a write | global handler folds the lock into the session → lock screen appears; the dialog's own toast says "Could not save record" |
| Error loading | no dedicated error UI; the table stays empty *(inferred)* |

### Endpoints

All under `/apis/v1`, JWT required. "Scope" = a non-admin is forced to their own `employeeId`; a non-admin without an
employee link gets 403 "Not permitted".

| Method & path | Role | Query / body | Returns | Errors |
|---|---|---|---|---|
| `GET /attendance/records` | any (scoped) | `employeeId?` (admin), `type?`, `from?`, `to?` (`YYYY-MM-DD`), `search?` (description contains OR employee name contains), `invalidOnly?=true`, `page?` ≥1, `limit?` ≥1 (default 15) | `{ data: Row[], pagination: { page, limit, total, totalPages } }` | 400 on bad params |
| `POST /attendance/records` | any (scoped) | `{ employeeId, date, checkIn "HH:MM", checkOut "HH:MM", type, description? }` | `Row` (201) | 404 "Employee not found"; 400 "Check-out must be after check-in."; 409 "Overlaps the 9:00 AM–1:00 PM segment."; 409 "This would leave more time logged than attended — reduce logged time first."; 423 lock |
| `POST /attendance/records/bulk` | **admin** | `{ records: CreateInput[] }` | `{ created, records: Row[] }` | 404 per unknown employee; the same 400/409 per row |
| `PATCH /attendance/records/:id` | any (own rows only) | partial create input (`employeeId` ignored) | `Row` | 404 "Attendance record not found" (also for another person's row); 400/409 as above, also checked on the **old day** when the date moves; 423 if the old or new day is a gap day |
| `DELETE /attendance/records/:id` | any (own rows only) | — | 204 | 404; 409 logged > attended; 423 |
| `GET /attendance/employees/options` | any (UI calls it for admins only) | — | `[{ label, value, avatarUrl, timezone, role }]` active people, name asc | — |

`Row` = `{ id, employeeId, employeeName, date "YYYY-MM-DD", checkIn ISO, checkOut ISO, type, description|null,
originTz, workedMinutes, invalidReason|null }` (shape confirmed in the exploration's API dump).

---

## Business rules & computations

### Types and buckets

| Type | Label | Bucket | Counts as worked / attended | Used by leave maths (Module 03) |
|---|---|---|---|---|
| OFFICE | Office | office | yes | — |
| HOME | Home | home | yes | — |
| BREAK | Break | break | no | — |
| HOLIDAY | Holiday | break | no | — |
| LEAVE_FULL | Full leave | leave | no | full day: deducts that day's required minutes; counts 1 day |
| LEAVE_HALF | Half-day leave | leave | no | half the day's required; counts 0.5 day |
| LEAVE_SHORT | Short leave | leave | no | deducts the record's span; no day count |
| PROBATION_LEAVE_FULL / _HALF / _SHORT | "… (probation)" | leave | no | same deductions; no accrual; counted separately |

### Per-record formulas *(from code)*

- `duration = max(0, round((checkOut − checkIn) / 60 000))` minutes — computed for every type (the field is called
  `workedMinutes` even for breaks and leave).
- `worked(set) = Σ duration where bucket ∈ {office, home}`; breaks and leave are tracked, never worked.
- `invalidReason`: `checkOut ≤ checkIn` → "Check-out is at or before check-in"; else `duration > 720` →
  "Single <bucket> block exceeds 12 hours"; else none. The SQL twin used by `invalidOnly` is
  `checkOut <= checkIn OR TIMESTAMPDIFF(SECOND, checkIn, checkOut) >= 43230`. Because new writes now refuse
  `checkOut ≤ checkIn`, only **legacy/imported** rows can carry the first reason; any new 12 h+ segment is saved and
  flagged.

### Write invariants (every create / update / delete; the "§4" rules) *(from code)*

1. **Impossible times** → 400: a new or changed segment needs `checkOut > checkIn`.
2. **No overlap** → 409: the segment may not intersect any other record of the same employee and date, **of any type**
   (breaks and leave included). Touching ends are allowed (`a.out == b.in`). Overlap test: `in < other.out && other.in < out`.
3. **Attended ≥ logged** → 409: after the write, the day's attended minutes (office + home) must stay ≥ the day's
   Σ time-entry minutes (Time Log). Only an edit or delete can break it; on an update that moves the date, both the new
   and the old day are checked.
4. **Concurrency:** each single-row write runs in a transaction that first takes a row lock on the person's Employee
   row (`SELECT … FOR UPDATE`) — the same mutex the time-log write takes — so (3) sees the other side's committed
   rows. Bulk create is not locked (it can only raise attended).
5. **Lock gate** → 423: before writing, a non-admin is refused if the lock is enabled, they are locked, and the write
   touches a day in their `missingDays` (both days for a move). Admins skip it. Body: `{ statusCode: 423, error:
   "AttendanceLocked", message: <admin's configured sentence>, lock: { thresholdDays, streak, missingDays,
   lockedSince } }`. Details in Module 04.
6. **Scope:** a non-admin's create always uses their own employee id; update/delete of someone else's row answers 404
   (no existence leak).

### Time and time zones

- Inputs are **wall-clock `HH:MM` on a calendar date**. The API stores the wall-clock **as the UTC portion** of the
  timestamp (`date T HH:MM:00Z`) — no offset conversion — and stores the employee's current `timezone` as `originTz`
  *(from code)*. The `date` column is the date the user typed, not one derived from an instant. The design doc
  describes true UTC storage with a materialised local date; the code deliberately does not do this.
- Display reads the stored `HH:MM` back unchanged (`9:00 AM`), so every viewer sees the employee's local clock.

### Per-employee attendance rules (what the roster fields mean here)

| Employee field | Effect on attendance |
|---|---|
| `timezone` (IANA, required) | copied to each new record as `originTz` |
| `active` | only active people appear in pickers (options); inactive people's rows still list |
| `joinedOn` | required hours and "missing day" checks start at this date (Modules 03/04) |
| `confirmedOn` (null or future = on probation) | no leave accrual while on probation; probation leave types exist for this period — but **nothing validates** that a probation type is used only on probation, or vice versa *(from code)* |
| `committedDailyMinutes` (null → 480) | fallback expected minutes on a working day without its own `expectedMinutes` |
| role | ADMIN sees all and bypasses the lock; EMPLOYEE is self-scoped |

Derived elsewhere from these records (cross-refs, not computed on this page):
- **Required(period)** = Σ over working calendar days in range, `date ≥ joinedOn`, `date < today` (employee tz), of
  `expectedMinutes ?? committedDailyMinutes ?? 480`.
- **Missing attendance day**: active employee, working day, `≥ joinedOn`, `< today`, zero records of any type →
  Data Quality "missing" and the lock streak (Module 04).
- **Daily alerts** treat holiday and all leave types as exempt from "nothing logged" alerts.

### Default range ("cycle") rule *(from code)*

Given a start day D (1–31) and today: if today's day-of-month ≥ min(D, last day of this month), the range starts
this month, else last month; `from = min(D, last day of start month)`; `to = (min(D, last day of next month) of the
following month) − 1 day`. Example: D = 21 → the 21st to the 20th of next month. D = 31 in a 30-day month clamps to
the 30th.

### Client summary rules

- Records tile = loaded row count (≤ 500); Days = distinct dates; Invalid = rows with a reason.
- Worked-by-day uses office + home only; the record sparkline counts all types.
- By-day groups by (employee id, date) and sums duration per bucket.

---

## Data touched

| Entity | Fields | Notes |
|---|---|---|
| **AttendanceRecord** | `id` (cuid), `employeeId` (no FK), `date` (DATE), `checkIn`, `checkOut` (DATETIME, wall-clock as UTC), `type` (enum of 10), `description` (text, null), `originTz`, `createdById`, `updatedById?`, `createdAt`, `updatedAt` | indexes `(employeeId, date)`, `(date)`; no relation to Employee, so deleting an employee **orphans** their rows (shown with name "—") |
| **Employee** (read) | `id`, `name`, `timezone`, `active`, `joinedOn`, `confirmedOn`, `committedDailyMinutes`, `photoPath`, user role | name join, `originTz`, pickers, row lock |
| **TimeEntry** (read) | `employeeId`, `date`, `minutes` | Σ per day for the attended ≥ logged rule |
| **Lock settings / status** (read) | enabled, threshold, message, missing days | write gate (Module 04) |
| **View prefs** (per user) | slice `attendance`: `view`, `filters{employeeId,type,from,to,invalidOnly}`, `cycleStartDay` | app-wide prefs store |

Not stored, always derived: buckets, worked/required totals, invalid flags, missing days.

---

## Pain points in the reference app

1. **Silent 500-row cap.** The page fetches one page of 500 and summarises it; the "Records" tile, worked hours,
   charts and table quietly cover only the newest 500 rows when no range is set. The API's `total` is ignored.
2. **Quick-entry presets collide with the overlap rule.** "Office day" and "Remote day" create a break inside the
   office/home segment → the second write fails after the first succeeded (partial day, generic error). The presets
   predate the tightened overlap rule.
3. **Error messages are swallowed.** Precise API reasons (overlap with which segment, logged > attended, unknown
   employee) become "Could not save record" / "Bulk import failed".
4. **Admin can't move a record to another person** — the edit dialog offers it, the API ignores it.
5. **Misleading search**: placeholder "Search descriptions…", but descriptions are not searched (client filter over
   visible columns); the server's real `search` (description + name) is unused.
6. **Inconsistent formats**: `YYYY/MM/DD` in Records vs `YYYY-MM-DD` in By day; donut legend in raw minutes; the
   Columns picker leaks a raw id.
7. **"Days" bar** fills against a hard-coded 10, so it is full for any normal fortnight and meaningless.
8. **No server pagination, no totals row, no export** on the list; By day has no per-person subtotal.
9. **Quick entry is non-atomic** (N sequential POSTs); bulk entry has no description column and no per-row error
   reporting — the first bad row fails the batch with a generic toast.
10. **Probation leave types are free choice**, not tied to `confirmedOn`; leave types are accepted on non-working days
    and holidays; future dates are accepted without warning.
11. **Time model drift**: the design calls for UTC + materialised local date, the code stores wall-clock-as-UTC with the
    typed date — fine for display, but `originTz` is the employee's *current* zone, not the zone of the event.
12. **Duration field named `workedMinutes`** for breaks and leave invites misuse.
13. Lock UX: a "New" record on a gap day is only refused after submit (423), then a full-screen notice replaces the
    dialog context.

---

## TIDEMARK

**Where it lives.** Sidebar group **People & time → Attendance** (route `/attendance`). The canvas is off-white, cards
white, ink text, the single indigo accent reserved for the primary action ("New record"), the selected segment, and
the worked-hours series. Breaks and leave use neutral and one muted secondary tone, not four competing colours.

### What changes

| Area | Reference | TIDEMARK |
|---|---|---|
| Period | free range + gear popover for a cycle day | a **period picker** with month stepper, "This cycle" (per-user cycle start day), "Last 7 / 30 days", custom range — always set; there is no "everything" state |
| Data volume | 500 rows, client-side | server-paged table; KPIs and charts come from a **computed view** over the whole period (not the visible page) |
| KPIs | Records / Worked / Days (fixed max 10) / Invalid | **Worked** (vs required for the period when one person is selected), **Days present**, **Leave days**, **Needs review** (invalid + overlaps) — each a kpi card with a sparkline; "Needs review" links to Data Quality |
| Charts | single-series columns + donut in raw minutes | **stacked columns** office / home per day with a dashed "required" line when one person is selected; type split as a **splits meter** (one 100 % bar: office · home · break · leave) in hours |
| Table | Records / By day toggle | Tabs **Segments** and **Days**; Days is a grouped table (one group per person, foldable, with a totals row per group and overall) |
| Errors | generic toasts | the API's sentence shown inline in the dialog (e.g. "Overlaps the 9:00 AM – 1:00 PM segment"), field-level where possible |
| Quick entry | 4 presets, sequential, two of them broken | presets defined as **non-overlapping** segment lists (Office day = Office 09:00–13:00, Break 13:00–13:45, Office 13:45–17:30), written in **one atomic call**; preview shows totals ("7h 45m worked") |
| Bulk entry | 3-row form, all-or-nothing, no reasons | spreadsheet grid with paste from a sheet, a description column, per-row validation status before submit, then atomic commit |
| Edit employee on a record | offered, ignored | removed; admins delete and re-create (or a "Move to…" action that does both atomically) |
| Search | misleading | real server search on description and name |
| Lock | 423 after submit | date picker marks gap days as locked for a locked employee and the Save button explains why before submit; the lock screen itself is Module 04 |
| Probation types | free | offered only when the record date is before the person's confirmation date (and the plain leave types only after) |
| Formats | mixed | one date format (`Wed 2026/10/28` style from the app's formatter), durations always `Xh Ym` |

### Screen composition (kit elements and blocks)

| Part | Draws it | Gap ids (elements.md) | Generator fallback today |
|---|---|---|---|
| Page heading + actions | `pageHeader` (actions: `tabs` segmented Segments/Days, primary "New record" with a `menu` for Quick entry / Bulk entry) | C21 (`menu`) | separate buttons |
| Period control | `periodPicker` with cycle preset | **C12** | typed `query` dates + links |
| Employee / type / review filters | `filters` with **active chips** (employee, type, "Needs review"), saved per user | **B8**, **D16** | `filters` dialog; URL query only |
| KPI row | `kpiCard` / `statGrid` (value, hint, sparkline, link) | **C17** | kit `kpi` block over stored rows |
| Worked by day | `chart` stacked columns + dashed compare series | **B1** | one series per chart |
| Type split | `meter` **splits** variant | **B2** | bar meters per bucket |
| Segments table | `dataTable` with row actions, server paging, status chip for invalid | B4, **C21** (`rowActionMenu`) | plain `dataTable` + per-row buttons |
| Days table | `dataTable` **grouped & foldable** with a totals row | **B4** | flat `dataTable` over a per-day aggregate |
| Record dialog | `dialog` + kit form (`field`s: person combobox, date `calendar`, type select, time in/out, note) with an **hours:minutes** duration readout | **B12** | kit form; `minutes` typed beside the times |
| Quick entry | `dialog` with preset `card`s (radio group) and a preview `facts` list; one procedure call | — (preset data in the manifest) | same, as a `recordPreset` procedure |
| Bulk entry | `spreadsheetGrid` (paste, per-row status) | **C28**, C14 (`repeater` as the simple tier) | `crud` one row at a time |
| Lock notice / disabled days | `lockScreen` + per-day disabled dates in the date field | **C25** | `emptyState` banner |
| Toasts | kit toasts with the API message | C21 (`toast`) | kit toasts |

### Data and rules in the generated app

- **Entity `AttendanceRecord`** (fields as in *Data touched*, with a real relation to Employee and soft delete via
  **D5** so deleting a person never orphans rows). Type is an enum of the same 10 values with a `bucket` map in the
  manifest.
- **Duration**: computed `minutes = checkOut − checkIn` needs the datetime-difference operator (**D2**); until then
  the generator stores a `minutes` input beside the times and an invariant keeps `checkOut > checkIn`.
- **Overlap and attended ≥ logged** (**D8**): `recordAttendance` procedure with a `notExists` overlap check on the
  same person and day; the logged-vs-attended check runs against a per-day `DaySheet` total kept by `aggregate` steps.
  The employee row-lock becomes the procedure's transaction.
- **Worked / required per period, per-day buckets, invalid flags** are computed-on-read (**D1** views:
  `attendanceDay { person, date, office, home, break, leave, worked }`, `attendancePeriod { worked, required, … }`).
  Fallback: KPIs as `stat` sums over stored rows; no required line.
- **Scope**: employees read and write only their own rows (owner scope on `employeeId`); admins all. Bulk entry is
  admin-only.
- **Lock gate**: a `pre` guard on every attendance write that calls the lock status (Module 04, **D17** for the sweep);
  admins exempt; answer 423 with the missing days so `lockScreen` (C25) can render without a second call.
- **Prefs** (period, filters, tab, cycle start day) in the per-user `prefs` scope (**D16**); fallback URL query.
- **Export** of the Segments and Days tables as CSV/xlsx when **D12** lands.

### Seed (for demo data)

Invented people (e.g. Maya, Omar, Lena) in two time zones, three weeks of segments shaped like real days (office
morning, break, office afternoon; some home days; a half-day leave; one probation full leave for a recent joiner),
**one invalid legacy row** (a 13-hour office block) and **one missing working day** so Data Quality and the lock have
something to show.

### Open questions

1. Should TIDEMARK keep the reference's "wall-clock as UTC" storage (simple, display-stable) or store true UTC plus a
   materialised local date as its own design doc says?
2. Is a break **inside** an office segment (the reference presets' model) a valid way to record lunch, with worked =
   office − break, or must segments never overlap (the current API rule)? TIDEMARK assumes the latter.
3. Should leave types be refused on non-working days and holidays, and should future-dated office/home records be
   allowed?
4. Does an admin need to reassign a record to another person, or is delete + re-create enough?
