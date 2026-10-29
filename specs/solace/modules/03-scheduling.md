# Scheduling: appointments, availability, holidays

> Part of the SOLACE Clinic spec ([README](../README.md)). Written from a look-only exploration of the reference app (28 Oct 2026); *(from code)* = read from its front-end code, *(inferred)* = an action not executed.

> Group slug `scheduling`. Explored look-only on 2026-10-28 with the guarded browser (roles SA = Super Admin, RC =
> Receptionist, MA = Medical Assistant, HP = Healthcare Provider) plus the app's minified code (Angular 19 bundle).
> Facts marked *(from code)* were read in the bundle, *(observed)* were seen in the browser, *(inferred)* are
> deductions. No record was created, changed or deleted.
> Data shapes: (working notes) (shapes only, no personal data).

## Overview

Scheduling is the front desk's main working surface and the provider's day plan. It answers three questions:
**who is booked when** (Appointments), **when can each provider be booked** (Availability = recurring weekly
"doctor schedules" per provider), and **when is the clinic closed** (Clinic Holidays). All three feed one slot
engine that runs in the browser: bookable slots = provider availability windows (weekly rules with a date range)
minus unavailability windows minus clinic holiday windows, cut into pieces of the selected service's duration, with
existing appointments marking a slot "taken" (double-booking is allowed, with a warning and a density colour).

- **Users.** Receptionists (book, reschedule, cancel, notes), medical assistants (same, no availability editing),
  providers (own day, availability), super admins (everything + clinic holidays). The permission model allows a
  user to be limited to "own provider only" (no `APPOINTMENT_MANAGE_ALL_PROVIDERS`); none of the four test roles is
  limited in this tenant (SA bypasses all checks).
- **Time zone.** Every date computation uses the **selected clinic's time zone** (the header shows
  "Clinic · UTC+14" for the test clinic), not the browser's: "today" on the calendar was 29 Oct while the browser
  (America/Chicago) was on 28 Oct *(observed)*.
- **Connections.** An appointment links to a **patient** (search or inline registration), a **provider** (doctor),
  a consultation **service** (sets the duration), an optional **doctor schedule** (the availability window it was
  booked into), a **visit/service instance** once the patient is checked in (→ Encounters / Services module, whose
  state machine drives the "Checked-In" colour), a **visit note** (SOAP note; finalised notes lock rescheduling),
  **payments/claims** (payment status, generate claim), **insurance** (snapshot of active policies stored on the
  appointment), **patient notes** ("appointment notes" sticky notes) and **e-mail actions** (patients cancel or
  reschedule from a tokenised link without signing in).
- **Size of the test data** *(observed via GET)*: 79 providers, 15 with availability (71 weekly rules), 3,467
  appointments between Oct 2025 and Jan 2027 (sample of 1,000: 872 NEW, 128 CANCELED, 192 waiting-list entries,
  776 follow-up / 224 first visits, durations mostly 10 or 30 min, up to 250 min), 6 clinic holidays, 19,202 rows in
  the appointment/service transition log.

## Screen inventory

| # | Screen | Route / how to open | SA | RC | MA | HP | Kind |
|---|---|---|---|---|---|---|---|
| 1 | Appointments (calendar: day / week / month) | `/dashboard/schedule`, nav "Appointments" | ✓ | ✓ | ✓ | ✓ | page |
| 1a | Provider picker menu | toolbar "Select provider" / "+ Add provider" | ✓ | ✓ | ✓ | ✓ | menu |
| 1b | Service filter | toolbar "Service" (All services) | ✓ | ✓ | ✓ | ✓ | autocomplete |
| 1c | Status legend + breakdown tooltip | toolbar row 3 | ✓ | ✓ | ✓ | ✓ | inline |
| 1d | Appointment hover card ("detail popover") | hover a card / list row; click a list row | ✓ | ✓ | ✓ | ✓ | popover |
| 1e | Grid context menu | right-click empty grid / month cell | ✓ | ✓ | ✓ (book only) | ✓ | menu |
| 1f | Overlapping-appointments popover | hover a "+N" collage card | ✓ | ✓ | ✓ | ✓ | popover |
| 1g | Month "+N more" popover | month cell "+N more" | ✓ | ✓ | ✓ | ✓ | popover |
| 1h | Availability ("add hours") mode inside Appointments | toolbar toggle "Availability" / context menu | ✓ | ✓ | – | ✓ | mode |
| 2 | Appointments list view | toolbar "List" | ✓ | ✓ | ✓ | ✓ | page view |
| 3 | Book Appointment drawer | free slot click; "Book appointment"; context menu "Book Appointment" | ✓ | ✓ | ✓ | ✓ | side drawer |
| 3a | View / Edit appointment drawer, Edit details | hover card pencil; (code) view/edit actions | ✓ | ✓ | ✓ | ✓ | side drawer |
| 3b | Waiting-list drawer (Add / Edit waiting list entry) | *(from code)* no entry point in current UI | – | – | – | – | side drawer |
| 3c | Clinic-holiday booking confirm | picking a slot that falls on a holiday | ✓ | ✓ | ✓ | ✓ | confirm dialog |
| 3d | Service-duration warning | details edit: service longer than availability | ✓ | ✓ | ✓ | ✓ | confirm dialog |
| 4 | Reschedule dialog (month × hour grid) | hover card → Reschedule | ✓ | ✓ | ✓ | ✓ | dialog (95vw) |
| 4a | Reschedule confirm | pick a slot in 4 | ✓ | ✓ | ✓ | ✓ | dialog |
| 5 | History (reschedule / cancellation) | hover card → History | ✓ | ✓ | ✓ | ✓ | dialog + tabs |
| 6 | Cancel appointment (reason) | hover card → Cancel | ✓ | ✓ | ✓ | ✓ | dialog |
| 7 | Appointment notes | hover card → Notes; sticky-note icon on a card | ✓ | ✓ | ✓ | ✓ | dialog |
| 8 | Availability (calendar day / week) | `/dashboard/availability`, nav "Availability" | ✓ | ✓ | – (redirect) | ✓ | page |
| 8a | Availability list view ("Provider Availability") | toolbar "List" | ✓ | ✓ | – | ✓ | table |
| 8b | Availability row menu | click a list row | ✓ | ✓ | – | ✓ | menu |
| 9 | Set / Edit Availability drawer | "Set availability", context menu, drag on grid, click a block, row menu "Edit" | ✓ | ✓ | – | ✓ | side drawer |
| 9a | Delete availability confirm | drawer "Delete" / row menu "Delete Availability" | ✓ | ✓ | – | ✓ | confirm dialog |
| 10 | Clinic Holidays (table + calendar preview) | `/dashboard/settings` → tab "Clinic Holidays" | ✓ | – | – | – | settings tab |
| 10a | Create / Edit Holiday drawer | "Add Holiday"; row menu "Edit" | ✓ | – | – | – | side drawer |
| 10b | Delete holiday confirm | row menu "Delete" | ✓ | – | – | – | confirm dialog |
| 11 | Appointment & service state transitions (log) | `/dashboard/settings` → tab of that name | ✓ | ✓ | ✓ | ✓ | settings tab |
| 12 | Patient e-mail action: cancel / reschedule | `/actions/appointment/cancel?token=…`, `/actions/appointment/reschedule?token=…` (public) | public | | | | public page |
| 12a | Appointment summary / result | `/actions/appointment/summary` (only after 12) | public | | | | public page |
| 13 | Select Booked Appointment | Encounter form → "Add Booked Appointment" | ✓ | ✓ | ✓ | ✓ | dialog |
| 13a | "Add to a different encounter date?" | linking a booked appointment to another day's encounter | ✓ | ✓ | ✓ | ✓ | dialog |
| 14 | Seed Appointments (dev tool) | settings "Visit Notes" panel — tab not listed today | – | – | – | – | dialog |
| – | `app-appointment-dialog` (booking form in a dialog) | *(from code)* opener exists but is not bound to any control | – | – | – | – | dialog |

Not scheduling despite the name *(from code)*: `app-ap-hover-menu` is the hover dropdown button of the visit note's
Assessment & Plan section; `app-hover-menu` / `app-hover-menu-list` are the top/side navigation dropdowns
("Visit notes", "More"); `app-provider-autocomplete` searches *external* referral providers by taxonomy and ZIP
radius ("No providers found within 5 miles of the patient's ZIP code…"); `app-date-range-picker` is the shared
day/range picker of dashboards and reports. They are described briefly under "Reusable elements".

---

## 1. Appointments — `/dashboard/schedule`

- **Route / entry:** nav item "Appointments" (icon calendar_month, permission `VIEW_APPOINTMENTS`). Lazy module
  `SchedulingModule`; the same shell serves `/dashboard/availability` in "availability" mode. A sub-route
  `/dashboard/schedule/orders/:id` opens lab orders of an appointment (other group).
- **Roles:** all four. Differences *(observed + from code)*:
  - "Appointments | Availability" mode toggle and the context-menu items "Appointment mode / Availability mode":
    need `VIEW_AVAILABILITY` **and** `DOCTORSCHEDULE_CREATE_SCHEDULE` → SA, RC, HP; **hidden for MA**.
  - "Register" button: `PATIENTS_CREATE_PATIENT` and not read-only → all four.
  - Read-only mode (all write controls disabled): user has `AUDIT_READ_ONLY_ACCESS`, or lacks both
    `APPOINTMENT_CREATE` and `APPOINTMENT_UPDATE_APPOINTMENT` → none of the test roles.
  - Multi-provider selection: any staff user (`hasStaffAccess` = not a PATIENT role).
  - "Own provider only" (no `APPOINTMENT_MANAGE_ALL_PROVIDERS`): on first visit the user's own provider is
    pre-selected; availability actions are limited to self *(from code; not reproducible — every test role has the
    permission)*.
- **Purpose:** see and act on appointments of one or many providers over a day, week or month; book into free
  slots; jump to the list view for searching and filtering.
- **Layout (calendar, top → bottom)** *(observed)*
  1. **Header band** (dark navy, full width): page title "Appointments" with a **Calendar | List** segmented
     toggle under it; centre: date navigator (‹, date label button with calendar icon that opens a date picker, ›),
     "Today" button, **Day | Week | Month** segmented toggle; right: "Register" (outlined), **Appointments |
     Availability** segmented toggle (interaction mode), divider, primary "Book appointment".
  2. **Filters row** (white): "Providers" label + provider chips (coloured initials avatar, full name, × to
     remove when more than one) + "+ Add provider" (or "Select provider" when none); right: "Service" autocomplete
     ("All services").
  3. **Legend row:** status dots with counts "Booked n · Checked-In n · No-show n · Cancelled n" (dotted underline
     when a breakdown tooltip exists), centre "Show weekends" checkbox (week view only), right a hint "Click to view ·
     Hover for actions · Right-click to book" (or, in availability mode, a banner "Drag to set hours · Click a block
     to edit" with ×).
  4. **Calendar** (fills the rest, scrolls vertically): time gutter with 15 hourly rows labelled 8:00 AM … 10:00 PM
     (covers 08:00–23:00; 100 px per hour, 15-minute grid lines), day columns with "SUN 25" headers (today's date in a filled circle and a tinted
     column), red now-line with dot on today.
  5. **Docked side drawer** (right, ~430 px) when booking/viewing: the calendar shrinks instead of being covered.
  6. A thin indeterminate progress bar under the header while data loads; a skeleton grid on first load.
- **Data shown:**
  - Day columns: week = 7 (or 5 with "Show weekends" off), day = one column **per selected provider** with a
    provider header (coloured initials + name; a waiting-list count badge exists in code but is switched off),
    month = 6×7 cells (42) including grey "other month" days.
  - **Appointment card** (week/day): left border + tint by display status; line 1 patient name (bold, coloured);
    line 2 "Provider · 9:00 AM · Service" (provider shown only when several providers are selected); chip
    "Follow-up" (orange) or "First Visit" (blue) from `visitType`; right icons: visit type `person` (in-person) or
    `videocam` (telehealth), sticky-note button when the appointment has open notes (count in tooltip).
    Height = duration (default 30 min); position = start minute.
  - **Overlaps:** 2 overlapping appointments are drawn as a stack (second offset 40 px right); 3+ become a
    "collage" card showing the first two stacked plus a dashed blue card "N" + "Name, Name…" that opens a list
    popover on hover ("N overlapping appointments"). Cancelled cards and reschedule ghosts sort behind active ones.
  - **Reschedule ghost:** at the old time of a moved appointment, a hatched dashed card "Patient · Moved to
    10/27/26 11:30 AM" (+ " · Cancelled" if the moved appointment was later cancelled); title "From <old provider> →
    To <new provider>". Loaded from `GET /appointments/reschedule-placeholders`.
  - **Free slots** (appointments mode, only when a **service is selected** in the toolbar — otherwise no slot
    duration is known and nothing is drawn): pale-green cells inside the provider's availability windows on today
    and future days; hover darkens; mousedown opens the Book drawer at that time.
  - **Holidays:** red full-height block "Clinic Holiday - <name>" (full day) or orange block "Clinic closed -
    <name>, 8:00 AM - 6:00 PM" (partial) over the hours; in month view a red/orange chip at the top of the cell.
    Appointments that already exist on a holiday remain visible *(observed in month view)*.
  - **Month cell:** date number, holiday chips, up to **3** appointment pills ("FU"/"FV" chip + "First L." short
    name, struck-through when cancelled, faded when past), then "+N more".
  - **Legend counts** cover the visible range (day/week/month) for the selected providers, including waiting-list
    entries in range; tooltip per status "As scheduled: n / Rescheduled: n" (only when count > 0).
  - Past (before clinic today) checked-in / no-show cards are drawn at 50–60 % opacity.
- **Sort / filter / search:** providers (multi), service (filters appointments to that service *and* sets the
  slot length), date range (navigator); no free-text search in calendar mode (list view has it).
- **Row/card click behaviour:** hover (≥200 ms, pointer devices only) opens the detail hover card; moving to
  another card switches after 350 ms; leaving closes after 275 ms unless the pointer enters the card. **Clicking a
  card only closes the hover card** — the "Click to view" hint is misleading *(observed + from code)*.
- **Actions:**

| Control | Result | Permission |
|---|---|---|
| Calendar / List | switches layout; list keeps providers, range and service | – |
| ‹ / › | previous / next day, week or month | – |
| Date label (calendar icon) | date picker → jump to a date | – |
| Today | jumps to today **and switches to Day view** | – |
| Day / Week / Month | granularity (Month hidden on the Availability page) | – |
| Register | opens the new-patient registration page `/dashboard/patient/form/` (Patients group) | `PATIENTS_CREATE_PATIENT` |
| Appointments / Availability | toggles availability ("add hours") mode, see 1h | `VIEW_AVAILABILITY` + `DOCTORSCHEDULE_CREATE_SCHEDULE` |
| Book appointment | opens the Book drawer (3) | `APPOINTMENT_CREATE` or `APPOINTMENT_UPDATE_APPOINTMENT` |
| Provider chip × / picker | removes / adds providers (min 1) | – |
| Service | filters + sets slot length | – |
| Show weekends | 7 ↔ 5 day columns (week view) | – |
| Free slot (mousedown) | Book drawer at that time | as Book |
| Right-click grid | context menu (1e) | – |
| Hover / sticky-note icon on a card | hover card (1d) / notes dialog (7) | – |

- **States:**
  - No provider selected: empty grid, all counts 0, "Book appointment" and the mode toggle disabled *(observed)*.
  - Loading: skeleton grid (first load) and top progress bar (refresh).
  - Error loading providers: dialog "Error — Failed to load doctors" with "Close".
  - Holiday on the visible days: blocks as above. No explicit empty state when providers have no appointments.
- **Persistence:** the provider selection is saved per user and clinic in browser storage under
  `scheduling:selectedProviderIds:<userId>:<clinicId>` (JSON array of provider ids; removed when empty; filtered
  against the current provider list; all keys with this prefix are cleared at sign-out). Granularity, layout
  (calendar/list), selected date, weekends and mode live in a page-scoped state service and reset when leaving the
  page *(from code)*. Default view: Week of today.
- **API (reads):**
  - `GET /doctors?page=1&per_page=100` → `records[] {doctorId, user{userId, firstName, lastName, fullName, email,
    phoneNumber}}`, `meta{total,count,per_page,page,pages}` — **only the first 100 providers are ever loaded**.
  - `GET /doctor-schedules/by-doctors?doctorIds=a,b&page=1&per_page=1000` → map doctorId → schedule rules (cached
    per provider for the session).
  - `GET /appointments/?doctorId=a,b&page=1&per_page=1000&includeCancelled=true&dateFrom=<ISO>&dateTo=<ISO>
    [&serviceId=]` → appointments in the visible range (range boundaries are clinic-day instants).
  - `GET /appointments/reschedule-placeholders?doctorId=a,b&dateFrom&dateTo` → `[{appointment, originalDate,
    fromDoctorId, fromDoctorName}]`.
  - `GET /clinic-holidays?clinicId&dateFrom=YYYY-MM-DD&dateTo=YYYY-MM-DD` → holidays (cached per range).
  - `GET /service?serviceType=CONSULTATION&page&per_page` (service filter, paged 30 per request).
  - `GET /appointments/waiting-list/count/batch?doctorIds&date` → per provider 7 numbers (Sun–Sat) *(code calls
    it, the badge that shows it is turned off)*.
- **Rules:**
  - Visible hours are fixed 08:00–23:00 (rows labelled 8 AM … 10 PM). Appointments before 8 AM or after 11 PM are
    not shown; a "hide empty rows" option exists in code but has no control.
  - Drag snapping 5 min; a click without drag in availability mode proposes 30 min.
  - Today's column starts accepting new slots/ranges from "now" rounded up to 5 min; past days are not bookable.
  - A slot is "taken" if any non-cancelled, non-no-show appointment overlaps it; taken slots stay bookable
    (double booking) and are coloured from red (fully covered) to yellow (light overlap) with a count badge.
  - Display status per appointment (see Flows): Cancelled / No-show (explicit) → else Checked-In if a service
    instance (visit) exists → else **No-show if the day is in the past** (implicit, not stored) → else Booked.
  - Provider colour = hash of the provider id into 6 colours (green, brand blue, purple, red, cyan, orange);
    initials from first/last name ("DR" fallback).
- **UX notes:**
  - "Today" silently switches the view to **Day** (unexpected when the user was in Week/Month).
  - Free slots only appear after picking a service; nothing tells the user why the grid has no slots.
  - "Click to view" hint is wrong (click closes the hover card); on touch devices there is **no** way to act on
    a calendar card at all (hover card disabled when `(hover: hover) and (pointer: fine)` fails).
  - Selecting "Select all" puts all 79 providers as chips above the calendar, pushing the grid below the fold
    (); day view with many providers becomes unusably narrow.
  - Only the first 100 providers are loaded (silent truncation risk).
  - Month navigation and range changes refetch everything; on a slow server the grid shows stale/empty data
    without a loading cue for several seconds *(observed)*.
  - Legend "No-show" mixes explicit no-shows with past un-checked-in appointments.
  - Early-morning / late-night hours (before 8 AM, after 11 PM) cannot be shown at all; the grid always shows 15
    hours even when a provider works 4.
- **Kit mapping:** header band → `pageHeader` (actions + segmented toggles); date navigator → **NEW
  `periodNavigator`**; Day/Week/Month + Calendar/List → `tabs` (segmented); provider chips + picker → **NEW
  `entityMultiPicker`** (extends `combobox` multiple + `avatars`); service filter → `combobox`; legend → **NEW
  `statusLegend`** (built on `status` dots + `meter`-like counts); calendar grid → **NEW `resourceScheduler`**
  (extends `calendar`); cards → `card` (compact) + `status`; hover card → **NEW `hoverCard`** (+ `facts`);
  context menu → **NEW `contextMenu`**; side drawer → `dialog` (side sheet variant); skeleton → `emptyState`
  loading variant.
   (holidays).

### 1a. Provider picker (menu)

- **Entry:** toolbar button "Select provider" (none selected) / "+ Add provider" (some selected).
- **Content** *(observed)*: search box "Search providers" (filters by full name, case-insensitive; typing does not
  close the menu), link-button "Select all" / "Deselect all" (Deselect all appears when every visible provider is
  selected and more than one is; it keeps the first selected provider), then one row per provider: checkbox,
  coloured initials avatar, full name. "No providers found" when the search matches nothing.
- **Rules:** at least one provider must stay selected — the last checked box is disabled and chip × is hidden for
  the last chip; with a search active, Select/Deselect all apply to the filtered rows only; search text resets
  when the menu closes; changes apply immediately (no Apply button).
- **In availability mode** the picker is a single `mat-select` "Select provider" (80 options = placeholder + 79).
- **Kit:** **NEW `entityMultiPicker`** (combobox multiple + avatars + select-all).

### 1b. Service filter

- `api-select` autocomplete over `/service?serviceType=CONSULTATION`, placeholder "All services", clear ×,
  30 per page with infinite scroll. Options observed: Well Visit, Sick Visit, and many test services.
- Effect: appointments of other services are hidden, legend recounts, **free slots appear** with the service's
  duration as slot length, and the Book drawer pre-fills the service.
- **Kit:** `combobox`.

### 1c. Status legend

| Legend item | Dot colour | Card style (border / background / name colour) | Meaning *(from code)* |
|---|---|---|---|
| Booked | brand blue | blue border, pale blue tint, dark blue name | NEW, no visit yet, today or future |
| Checked-In | green #10b981 | green border, mint tint, dark green name | appointment has a service instance (visit) |
| No-show | red #ef4444 | light red border, pink tint, dark red name | NO_SHOW, **or** past day without a visit |
| Cancelled | grey (muted) | grey border, grey tint, struck-through name and service | CANCELED |

Extra card treatments: **rescheduled** (has reschedule history) = 6 px striped left edge (violet + status colour);
**past** = 50–60 % opacity; **reschedule ghost** = hatched white card with dashed grey/violet outline.
Tooltip on a count: "As scheduled: n ⏎ Rescheduled: n".
- **Kit:** **NEW `statusLegend`** (status dots with counts and breakdown tooltips; clicking could filter — it
  does not today).

### 1d. Appointment hover card (`appointment-detail-popover`)

- **Entry:** hover an appointment card (week/day/month, overlap popovers) or a list-view row; click a list row.
  340 × up to 560 px, positioned beside the column (flips to stay on screen), fade/slide animation, transparent
  backdrop closes it, Escape closes it.
- **Header:** initials avatar, patient name, status pill (BOOKED / CHECKED-IN / NO SHOW / CANCELLED) with
  "(Rescheduled)" suffix, visit-type badge (Follow-up / First Visit), **pencil** button (edit details).
- **Last-seen banner** (when the patient has one): calendar icon "Last seen: <provider> [Inactive] · <date>".
- **Facts** (label → value, "—" when empty) *(observed)*: Time ("8:30 AM – 9:00 AM"; shows the literal text
  "NULL" for waiting-list entries — bug), MRN (format `AAA-0000000`), Phone (last 10 digits, no
  formatting), Service, Appointment Type (In-Person / Telehealth), Reason, Payment (Self Pay / Insurance),
  Insurance ("UNINSURED" or "INSURED (<company>)"), Primary Insurance, Provider.
- **Actions** (footer buttons):

| Button | Does | Enabled when *(from code, observed)* | Permission |
|---|---|---|---|
| ✎ (header) | opens the drawer in **Edit details** mode | not cancelled / no-show | `APPOINTMENT_UPDATE_APPOINTMENT` |
| Intake form | opens the patient's registration form in a **new tab** (`/dashboard/patient/form/<patientId>`) | always | – |
| Notes (+count) | opens Appointment notes dialog | always | `VIEW_APPOINTMENTS` (to open), `APPOINTMENT_NOTES_ACCESS` (to add) |
| PHR | opens the patient health record in a **new tab** (`/dashboard/new-phr/<patientId>`) | always | `PHR_ACCESS` (button hidden without) |
| Reschedule | opens the Reschedule dialog | display status Booked **and** visit note not finalised | `APPOINTMENT_UPDATE_APPOINTMENT` |
| History | opens History dialog | always | – |
| Cancel | opens Cancel dialog | Booked, or Checked-In whose visit is not Complete/Closed; never for no-show/cancelled/finalised note | `APPOINTMENT_UPDATE_APPOINTMENT` |

Observed button states: Booked → all enabled; Checked-In → Reschedule disabled, Cancel **enabled** (visit not
complete) or disabled; No-show → ✎, Reschedule and Cancel disabled; identical for SA, RC, MA, HP.
- **UX notes:** two different "edit" concepts (pencil = details only; no full edit/move from here); "Intake form"
  and "PHR" open new tabs; MRN/phone shown in a hover (privacy on shared screens); "NULL" time text.
- **Kit:** **NEW `hoverCard`** (anchored popover with header, `status`, `facts`, action bar) — the same card
  should open on click/tap and keyboard focus.

### 1e. Grid context menu (right-click)

| Where | Items *(observed)* |
|---|---|
| Week/day grid, appointments mode, user can add hours (SA/RC/HP) | "Book Appointment", "Appointment mode" (on), "Availability mode" |
| Same, MA | "Book Appointment" |
| Month cell (appointments) | "Book Appointment", "Set Availability" |
| Availability page grid | "Set Availability" |
| Appointments page in availability mode | "Book Appointment", "Appointment mode", "Availability mode" (on) |

- "Book Appointment" opens the Book drawer for the clicked day (and the clicked provider column in day view),
  disabled in read-only mode. "Availability mode" requires at least one provider. "Set Availability" from a month
  cell opens the availability drawer for all selected providers (blocked if the user may not set availability for
  all of them). The menu closes on any outside click or Escape. Plain absolutely-positioned buttons (no ARIA menu
  roles, no keyboard navigation).
- **Kit:** **NEW `contextMenu`**.

### 1f. Overlapping appointments popover / 1g. Month "+N more" popover

- 280 px card (max 360 px tall, scrolls): header = date ("10/27/2026") or "N overlapping appointments"; rows =
  time · short name · provider (when several providers) · sticky-note icon; empty "No appointments for this day.";
  footer link "Open day view" (month popover only) switches to Day view of that date. Rows open the hover card
  on hover/click. Closes on backdrop click / Escape.
- **Kit:** **NEW `hoverCard`** list variant.

### 1h. Availability ("add hours") mode inside Appointments

- **Entry:** toolbar toggle "Availability" (SA/RC/HP) or context menu "Availability mode". Not offered in Month
  view. Exit with "Appointments", the banner ×, or the context menu.
- **Effect** *(observed)*: banner "Drag to set hours · Click a block to edit"; appointment cards are dimmed under
  a scrim and not interactive; each selected provider's availability rules appear as green blocks (red for
  "unavailable" rules) side by side per provider; dragging on a column creates a time selection (5-min snap,
  cannot start inside an existing block, stops at the next block) that opens the Set Availability drawer for
  **all selected providers**; clicking a block opens Edit Availability for that rule.

---

## 2. Appointments — list view

- **Entry:** toolbar "List" (same page; the calendar is kept hidden). Uses the same providers, date range
  (day/week/month around the selected date) and service filter.
- **Layout:** generic data table ("lib-cc-general-table") with search box, column headers, column filter
  buttons, pagination footer "Showing 1–10 of 17 records · Per page 5/10/25/50 · ‹ ›"; the Book drawer docks on the
  right when open.
- **Columns** *(observed + from code)*:

| Column | Content | Sort | Filter |
|---|---|---|---|
| Patient | full name | ✓ | – |
| Provider | first + last name | ✓ | – |
| Date & Time | "10/29/2026 9:00 AM" (date only for waiting-list rows) | ✓ (default date desc) | date (single day) |
| Phone No. | US phone format, "N/A" | ✓ | – |
| Service | service name, "N/A" | ✓ | service names (multi) |
| Insurance | patient insurance status (INSURED / UNINSURED …) | – | – |
| Status (`app-schedule-table-status`) | pill: "New Appointment" / "No Show" / "Cancelled" (+ green pulsing dot when the visit is In Progress) | ✓ | NEW, NO_SHOW, CANCELED |
| Scheduling Status (`app-scheduling-status`) | icon: green check_circle "Scheduled appointment" / orange schedule "Waiting list entry" | – | Scheduled, Waiting |

The status pill component carries a wider shared palette *(from code)*: NEW (theme var), CONFIRMED, PRE_CONSULT_STARTED,
PRE_CONSULT_COMPLETED, CONSULT_STARTED, CONSULT_COMPLETED (theme vars, white text), CASH_PARTIALLY_RECEIVED (cream
#fef0c7 / brown #93370d), CASH_PAYMENT_CLEARED and PAYMENT_CLEARED (green #039855, white), NO_SHOW (theme var),
BILLING_ERROR (red #f44336), CANCELED (theme var), INSURANCE_VERIFIED (cyan #cffafe / #0e7490), BILLED (lavender
#f3e8ff / #7c3aed), CLAIM_DECLINED (#fca5a5 / #7f1d1d); 180 × 32 px rounded pills.

- **Behaviour:** row hover → hover card; row click → hover card (pinned). Filtering "Waiting" switches the table
  to waiting-list mode (empty text "No waiting list patients found"). Selecting a service changes the empty text
  to "No services found.". Search is free text (`searchString`).
- **Empty state:** icon + "No appointments found" + "Showing 0 of 0 records".
- **API:** `GET /appointments/?page&per_page&doctorId=a,b&sort=date&order=desc&dateFrom=YYYY-MM-DD&dateTo=YYYY-MM-DD
  [&date][&searchString][&appointmentStatus][&serviceId][&schedulingStatus=waiting|scheduled]&includeCancelled=true`.
- **UX notes:** the Status column shows **"New Appointment" for checked-in appointments** (the list maps display
  status back to NEW/NO_SHOW/CANCELED) — inconsistent with the calendar's "CHECKED-IN"; status pills are 180 px
  wide and dominate the row; no bulk actions; no export; no action column (everything goes through the hover card).
- **Kit:** `dataTable` (+ `filters` chip bar, `pagination`, `status`), **NEW `hoverCard`** on rows.

---

## 3. Book Appointment drawer (booking form component `*-appointment-form` + `appointment-form-interface` + `slot-selector`)

- **Route / entry** (all open the same docked right drawer, ~430 px, page stays usable):
  - mousedown on a **free slot** (green cell) → date, time and provider pre-filled *(observed)*;
  - toolbar **"Book appointment"** (enabled once ≥1 provider is selected; pre-fills the provider only when exactly
    one is selected; date = today) *(from code — the click is stopped by the look-only guard)*;
  - grid context menu "Book Appointment" (date of the clicked day, provider of the clicked column);
  - list view "Book appointment" (date today; loads the provider's week if needed, spinner "Loading slots...").
- **Roles:** SA/RC/MA/HP. Booking a **new** patient needs `PATIENTS_CREATE_PATIENT`, otherwise save shows
  "Select an existing patient — you cannot register new patients." Read-only users get the drawer in view mode.
- **Purpose:** create an appointment for an existing or a brand-new patient in one form.
- **Layout** *(observed )*: title "Book Appointment"; sections with small caps
  headings **PATIENT**, **VISIT DETAILS**, **DATE & TIME**; sticky footer "Cancel" + "Save & Confirm" (disabled
  until valid).
- **Fields:**

| Label | Control | Required | Validation / message | Options / source | Default | Depends on / shown when |
|---|---|---|---|---|---|---|
| Select Patient * | autocomplete (`api-select` on `/patients`), label = full name, secondary line = phone, placeholder "Patient", clear × | no (either this or the name/phone block) | – | patients of the clinic (paged search) | empty | hidden in edit mode; picking a patient fills and **locks** First/Last/Email/Phone, loads no-show risk and last-seen provider |
| (no-show risk icon) | icon next to "Select Patient *" with tooltip text from API | – | – | `GET /appointments/patient/:id/no-show-risk` → `{level: none\|low\|moderate\|high, tooltip}`; green check (none/low) or warning (moderate/high) | – | after a patient is picked |
| First Name * | text (`cc-input`, NAME rules) | yes (if no patient) | "First Name is required." / "Please enter only letters and spaces." *(observed for "Ab1")*; paste of invalid characters shows an inline paste error | – | empty | disabled when a patient is picked |
| Last Name * | text | yes (if no patient) | "Last Name is required." *(observed)*, letters and spaces only | – | empty | same |
| Last seen banner | read-only line | – | – | "Last seen: <provider> [Inactive] · <date>" | – | when the patient has a last-seen provider |
| Email | email | no | "Please enter a valid email address." *(observed)* | – | empty | disabled when a patient is picked |
| Phone Number * | country code select (flag, "+1") + number "(###) ###-####" | yes | "Mobile number is required" *(observed)*, "Mobile number is incorrect", "Mobile no. already registered!" | country list | +1 | disabled when a patient is picked |
| Provider * | autocomplete on `/doctors` (full name), clear × | yes | – | providers | the slot's / selected provider | read-only text in view mode; disabled in details-edit; **changing it clears the chosen slot** and reloads that provider's week |
| Service * | autocomplete on `/service?serviceType=CONSULTATION`, label = name, secondary = "N minutes", placeholder "Select Service" | yes | – | consultation services | the toolbar's service filter | **changing it clears the slot and changes slot length** to the service duration |
| Clinic | read-only text | – | – | appointment's clinic | – | edit/view only |
| Reason for Visit | text, placeholder "Chief complaint..." | no | – | – | empty → saved as "N/A" | – |
| Visit Type * | radio | yes | – | In Person, Telehealth | In Person | – |
| Payment * | radio | yes | – | Self Pay, Insurance | **Insurance** | – |
| Date & Time | `slot-selector`: week strip + slot buttons | yes (a slot) | "This time slot is already booked…" only when double booking is off (public page) | see below | slot clicked / today | waiting-list mode shows "Date" only (no times) |

- **Slot selector (Date & Time)** *(observed + from code)*:
  - Week header "‹ Oct 25 - Oct 31 ›" (adds the year when the week spans years; ‹ disabled when the whole previous
    week is in the past).
  - 7 day buttons "SUN 25" … past days disabled; a dot under each day: has-free / has-taken / has-mixed.
  - Legend "Free · Taken (density: red = full, yellow = light overlap)".
  - Heading "Select a time — Oct 30", holiday warnings for that day ("Clinic Holiday - <name>" or "Clinic closed -
    <name>, 9:00 PM - 11:00 PM"), double-booking info "Booked slots are already in use. Selecting one creates a
    double-booking for this provider.".
  - Grid of time buttons ("8:00 AM", "8:30 AM" …) at the service duration step: classes free / taken (tinted red →
    yellow by how much of the slot is covered, with a small count badge) / selected / on-holiday (warning icon +
    tooltip with the holiday text). Clicking the selected slot unselects it.
  - Prompts (`app-slot-info-prompt`: icon, title, subtitle): no service → "Select a service to view available slots" / "Available slots are based on the selected
    service duration and provider availability."; no slot → "No available slots for this service on this day." /
    "Try another date or select a different service"; loading → spinner "Loading slots...".
- **Actions:**

| Control | Result |
|---|---|
| Cancel | closes the drawer without saving; form reset *(observed)* |
| × / backdrop | same (drawer mode) |
| Save & Confirm | new patient: `POST /patients` (user: firstName, lastName, email or null, phoneNumber, **fixed temporary password**, isActive) then `POST /appointments`; existing patient: `POST /appointments`; toast "Appointment created successfully"; drawer closes; calendar reloads *(from code)* |
| picking a holiday slot | confirm "Clinic Holiday" — "This selected slot falls on clinic holiday "<name>". Are you sure you want to book appointment?" Yes / No; No clears the slot |

- **Payload `POST /appointments`** *(from code)*: `date` (ISO: chosen day + slot start in clinic time zone),
  `duration` (service duration, else slot length), `appointmentStatus` "NEW", `modeOfPayment` SELF_PAY|INSURANCE,
  `reasonOfVisit` (or "N/A"), `patientId`, `doctorId`, `serviceId`, `inPerson` (bool), `insuranceInfoSnapshot`
  (JSON string of the patient's active insurances fetched from `GET /insurance-info/patient/:id?activeOnly=true`),
  `doctorScheduleId` (the availability rule that contains the slot; null if none), `clinicId`, optional
  `smsConsent`, `termsAndConditionsConsent`.
- **Save enabled when** *(from code)*: form valid, date, provider, status, service and a slot are set, and either a
  patient is picked or first + last name + phone are filled.
- **Insurance vs cash:** the only choice is the Payment radio (Self Pay / Insurance); at save the patient's active
  policies are copied into `insuranceInfoSnapshot`. An "Edit Insurance" drawer (`app-insurance-edit-dialog`) that
  edits that snapshot (company, plan, member id, group no., state, expiry, active date, verification) and PATCHes
  `/appointments/:id` {insuranceInfoSnapshot, isConfirmed} exists in code but has no opener in the scheduling UI.
- **States:** loading slots spinner; saving spinner in the button; HTTP errors as error toast/dialog, after which
  the drawer closes (create) — the user loses the form on error (UX issue).
- **UX notes:** Payment defaults to Insurance even for uninsured patients; "Visit Type" here means
  In Person/Telehealth while the calendar's "visit type" chip means First Visit/Follow-up (two meanings of one
  word); the Service field's floating label overlaps its value (); patients
  created inline get a fixed temporary password (security smell); the drawer offers holiday slots although the
  calendar hides them; no duplicate-patient check before creating a patient inline.
- **Kit:** `dialog` (side sheet), `field`s, `combobox` (patient, provider, service), `choice` (radios), phone
  `field type=tel`, **NEW `slotPicker`** (week strip + slot grid + density legend), `status` with icon and
  tooltip (no-show risk), `facts`-like banner (last seen).

### 3a. View / Edit / Edit-details modes of the same drawer

| Mode | Title | Opened by | Editable | Save label → API |
|---|---|---|---|---|
| View | "View Appointment" | action `viewAppointment` *(code; no visible trigger in calendar)*; read-only users | nothing (form disabled), footer "Close" | – |
| Edit | "Edit Appointment" | action `editAppointment` *(code; no visible trigger)* | patient fields, provider, service, date & slot (edit keeps the current slot even if past), reason, visit type, payment | "Save & Confirm" → `PATCH /appointments/:id` {date, duration, appointmentStatus, modeOfPayment, reasonOfVisit, patientId, doctorId, serviceId, inPerson, doctorScheduleId, clinicId}; toast "Appointment updated successfully" |
| Edit details | "Edit Appointment" | hover card ✎ | Service, Reason for Visit, Visit Type, Payment only (patient, provider, date & time disabled) *(observed)* | "Save" → `PATCH /appointments/:id` {serviceId, duration, reasonOfVisit, inPerson, modeOfPayment} |

- In edit-details mode, choosing a longer service that no longer fits the provider's availability asks
  "This service duration exceeds the provider's availability. Are you sure you want to select this service?"
  (Yes / No → No restores the previous service).

### 3b. Waiting list drawer (present in code, not reachable)

- Titles "Add to Waiting List" / "Edit Waiting List Entry"; buttons "Add to Waiting List" / "Save & Close".
  Same patient + visit details, **date only** (no time), service may be locked when the patient already has an
  unlinked upcoming service of that type (`GET /service-instance/patient/:id/upcoming`).
- API: `POST /appointments/waiting-list` / `PATCH /appointments/waiting-list/:id` with {date, duration,
  reasonOfVisit, doctorId, serviceId, modeOfPayment, inPerson, isWaitingList: true, insuranceInfoSnapshot,
  patientId | (firstName, lastName, email, phoneNumber)}; toasts "Patient added to waiting list successfully",
  "Patient created and added to waiting list successfully", "Waiting list entry updated successfully".
- Waiting-list rows exist in the data (192 of 1,000 sampled) and are reachable via the list filter
  "Scheduling Status = Waiting" and the Reschedule dialog (rescheduling a waiting entry gives it a time). The
  per-day waiting-list count badges in the calendar header exist but are switched off.
- **SOLACE note:** decide explicitly whether a waiting list is in scope; today it is half-built.

### 3c. `app-appointment-dialog` (booking form inside a 1000 px dialog)

- Wraps the same form; loads the chosen provider's schedules (`GET /doctor-schedules/doctor/:id`),
  appointments (`GET /appointments/doctor/:id`), all doctors and the day's holidays itself. Its opener
  (`openAddAppointmentDialog` in the Encounter form) is not bound to any button → unreachable today.

---

## 4. Reschedule dialog (`app-reschedule-appointment` + `reschedule-calendar` + `slot-tooltip`)

- **Entry:** hover card → "Reschedule" (enabled only for Booked appointments whose visit note is not finalised;
  `APPOINTMENT_UPDATE_APPOINTMENT`). *The look-only guard stops this click; described from code.* Error message
  "This appointment has no provider; rescheduling is not available." when the appointment has no provider.
- **Layout:** dialog 95vw (max 1400 px) × 90vh. Header: "Reschedule Appointment - <provider>", subtitle "Select a
  new date and time for your appointment", info box "Current appointment: <Tue, Oct 27, 2026 9:00 AM> (30
  minutes)" + "Reason: …". Month navigation "‹ October 2026 ›" (tooltips "Previous month" / "Next month"). Bar
  "Change provider" with a custom listbox (✓ on the current one; "No providers available"). Body: **one row per day
  of the month** (sticky date label) × **one column per hour** (from the earliest to the latest slot hour, default
  08:00–18:00); each slot is a 28 px chip placed at its minute offset and sized by duration; taken slots tinted by
  density with a count badge; hover tooltip "9:00 AM / Tue, Oct 27, 2026 / 30 min / <holiday text>".
- **Data:** `GET /doctors?page=1&per_page=1000` (providers), `GET /doctor-schedules/doctor/:id`,
  `GET /appointments/doctor/:id` (all of the provider's appointments), `GET /clinic-holidays?clinicId&dateFrom&dateTo`
  (month). Slots are computed in the browser for each day of the month (past days empty; today from now), slot
  length = appointment duration; the appointment's current slot itself shows as taken (picking the same time is
  rejected).
- **Validation on pick** *(from code)*: past time → "Cannot reschedule to a past date/time"; same provider and same
  date/time → "Please select a different date/time"; slot without availability rule → "The selected slot is
  missing schedule information. Please refresh and try again.".
- **Kit:** `dialog` (full screen on phones) + **NEW `resourceScheduler`** in "month × hours" orientation (or reuse
  `slotPicker` with a month strip) + `combobox` for provider.

### 4a. Reschedule confirm (`app-reschedule-confirm-dialog`)

- 520 px dialog. Header icon + "Reschedule Appointment", × "Cancel rescheduling". Body: "Are you sure you want to
  reschedule this appointment?", "Please provide a reason for rescheduling.", **From → To** chips (date/time in
  clinic time zone like "Tue, Oct 27, 2026 9:00 AM", provider name under each), info banner when the target is
  taken: "This time is already booked. Confirming creates a **double-booking** for this provider.", warning banner
  with the holiday text when applicable.
- Field: **Rescheduling Reason *** textarea, placeholder "Enter rescheduling reason", max 500, live counter
  "n/500"; error "Rescheduling reason is required." after a confirm attempt with an empty reason.
- Buttons: "Cancel", "Confirm Reschedule" → `PATCH /appointments/:id/reschedule` {date ISO, doctorScheduleId,
  rescheduleReason (default "Rescheduled by clinic staff")} → toast "Appointment rescheduled successfully!", all
  dialogs close, calendar reloads; a reschedule ghost then marks the old slot.
- **Kit:** **NEW `reasonDialog`** (its "From → To" summary + banners + textarea with counter).

## 5. History dialog (`app-appointment-reschedule-history-dialog`)

- **Entry:** hover card → "History" (all roles). 784 px × max 680 px.
- **Layout** *(observed )*: icon chip + "History", subtitle = patient name, ×.
  Tabs **Reschedule | Cancellation**.
- **Reschedule tab:** vertical timeline (dot + spine); each entry card: FROM <old date/time> + provider →
  TO <new date/time> + provider, quote icon + reason, "person <rescheduled by> · <when>". Empty: "No reschedule
  entries yet." / "Past changes will appear here when this appointment has been moved.". Can focus one entry
  first (`focusRescheduleId`).
- **Cancellation tab:** entries FROM <state> → TO <state> (Title Case, e.g. "New" → "Canceled"), reason or "-",
  cancelled by · when. Empty: "No cancellation entries yet.".
- **API:** `GET /appointments/:id/reschedule-history` → [{id, previousDateTime, newDateTime,
  previousDoctorFullName, newDoctorFullName, reason, rescheduledByFullName, createdAt, fromWaitingList}];
  `GET /appointments/:id/cancellation-history` → [{id, appointmentFromState, appointmentToState, reason,
  cancelledAt, cancelledByFullName}].
- **Kit:** `dialog` + `tabs` + **NEW `activityTimeline`**.

## 6. Cancel appointment (`app-cancellation-reason-dialog`)

- **Entry:** hover card → "Cancel". 760 px, cannot be closed by backdrop.
- Title "Cancel Appointment", text "Are you sure you want to cancel this appointment?", field **Cancellation Note**
  (textarea, 5 rows, max 1000, placeholder "Enter reason for cancellation..."), error "Cancellation note is
  required." *(observed after touching the field)*. Buttons "Close" and "Cancel Appointment".
- Confirm → `PATCH /appointments/:id` {appointmentStatus: "CANCELED", reason} → toast "Appointment status updated
  successfully" → reload. A cancellation history entry is written server-side *(inferred from the history API)*.
- The same dialog component is reused by the public cancel page with "Cancellation Reason *" and "Cancellation
  reason is required.".
- **UX notes:** the dialog's two buttons "Close" vs "Cancel Appointment" are easy to confuse; no "notify patient"
  choice is shown (e-mail behaviour is server-side).
- **Kit:** `dialog` (confirm with reason) — generic **NEW `reasonDialog`** preset.

## 7. Appointment notes (`app-appointment-notes-dialog`)

- **Entry:** hover card → "Notes" (badge = number of open notes) or the sticky-note icon on a calendar card / month
  pill / list row. 55vw × 60vh; Escape and backdrop close it (unless saving).
- **Roles:** everyone with `VIEW_APPOINTMENTS` can read; adding and resolving need `APPOINTMENT_NOTES_ACCESS` (RC,
  MA, HP; SA by bypass) and not read-only; title is "Add note" for editors, "Notes" for readers.
- **Content** *(observed)*: form row "Note" input (placeholder "Enter note text", required) + "Add" button
  (disabled while empty; error "Please enter a note before adding."). List: "<date>: <author>" + "Resolved" badge or
  a "Resolve" button, then the note text. Empty: "No notes found for this appointment."; loading "Loading notes...".
- **API:** `GET /appointment-notes/all?filters={"appointmentId":…}`; `POST /appointment-notes` {appointmentId,
  note, notesReviewerName}; `PATCH /appointment-notes/:id` {isResolved: true}. Open notes drive
  `hasActiveNotes` / `activeNotesCount` on the appointment (sticky-note icon on cards).
- **UX notes:** no edit/delete of a note, author typed by the client (`notesReviewerName` from the session's full
  name), no visibility rules (all staff see all notes).
- **Kit:** `dialog` + `thread`-like list (simple) + `field` — or reuse `thread` with a "resolve" action.

---

## 8. Availability — `/dashboard/availability`

- **Route / entry:** nav item "Availability" (icon calendar_clock, `VIEW_AVAILABILITY`). Same shell as
  Appointments in "availability" mode.
- **Roles:** SA, RC, HP. **MA is redirected to `/dashboard/service-instances`** (no `VIEW_AVAILABILITY`)
  *(observed)*. Creating/editing needs `DOCTORSCHEDULE_CREATE_SCHEDULE` (all four have it); a user without
  `APPOINTMENT_MANAGE_ALL_PROVIDERS` may only manage **their own** provider: the "Set availability" button stays
  disabled with tooltip "You can only set availability for yourself. Select your own provider to continue." and
  drawers refuse other providers' rules *(from code)*.
- **Purpose:** define each provider's recurring weekly bookable hours (and explicit unavailable hours) that the
  slot engine uses.
- **Layout** *(observed )*: header band "Availability", Calendar | List,
  date navigator, Today, **Day | Week** (no Month), primary "Set availability" (disabled until a provider is
  chosen); filters row with a **single** "Provider" select ("Select provider" + all providers); no service
  filter, no legend. Calendar grid as in Appointments (08:00–23:00) with **availability blocks**: one block per
  rule occurrence, green (available) or red (unavailable), labelled with the provider's name, full rule length
  (e.g. 8:00 AM–11:00 PM every day); holiday blocks as in Appointments; no appointment cards.
- **Interactions:** click a block → Edit Availability drawer; drag on empty grid (today/future; 5-min snap; cannot
  start inside a block; stops at the next block) → Set Availability drawer with that range, the selection stays
  drawn as a movable/resizable band with handles ("Resize availability start/end") and a "9:00 AM – 5:00 PM" label
  while the drawer is open; right-click → "Set Availability"; "Set availability" button → drawer for today.
- **Default provider:** the signed-in user's own provider when the user is a provider; otherwise none
  *(from code; observed none for SA/RC/HP test users)*.
- **API (reads):** `GET /doctors?page=1&per_page=100`;
  `GET /doctor-schedules/doctor/:doctorId?page=1&per_page=1000&filters={"scheduleRange":["YYYY-MM-DD","YYYY-MM-DD"]}`
  → `records[] {id, doctorId, clinicId, dayOfWeek, startTime, endTime, startDate, endDate, slotPrice, isAvailable,
  createdAt}`; `GET /clinic-holidays?clinicId&dateFrom&dateTo`.
- **Rules (slot engine, from code):**
  - A rule applies on a date when `dayOfWeek` matches, `startDate ≤ date` and (`endDate` empty or `≥ date`), and
    (when a clinic is set) it belongs to the selected clinic.
  - Rules of a day are applied **in creation order**: an available rule is unioned in; an unavailable rule cuts
    its window out of what exists so far. Overnight windows (end ≤ start) are supported.
  - Bookable slots = (that result) − clinic holiday windows (full day = 00:00–24:00) − blocking appointments (for
    "free" cells), split from each window's start in steps of the slot length (service duration → provider
    default → 30 min); past slots dropped (edit mode keeps the appointment's own slot).
  - Slot density: for a taken slot, the share of minutes covered by appointments maps to a red→yellow colour.
  - **Breaks and exceptions** have no dedicated UI: a lunch break is an *Unavailability* rule on each weekday
    (e.g. 1–2 PM), a day off is an Unavailability rule for that single date, a temporary schedule is a rule with a
    short start–end range; clinic-wide closures are holidays *(inferred from the engine)*. Weekly templates = one
    rule per weekday.
  - `doctorScheduleId` for a booking = the rule whose window contains the slot start (latest created first in
    reschedule; first match otherwise).
- **UX notes:** one block per day for a multi-week rule hides the date range (start/end only visible in the
  drawer or list); no way to see several providers' availability at once on this page (single select), although
  the Appointments page's availability mode can; blocks carry the provider name even when only one provider is
  shown; no overlap warning between rules.
- **Kit:** `pageHeader`, **NEW `periodNavigator`**, `combobox` (single provider), **NEW `resourceScheduler`**
  (availability-editing mode: drag-create, move, resize, blocks), `dialog` side sheet.

### 8a. Availability list view ("Provider Availability")

- **Entry:** toolbar "List" (provider required). Empty without provider: "Select a provider to view availability
  records."; no rows: "No availability schedules found".
- **Table** *(observed )*: title "Provider Availability", "N records";
  columns **Day** (WEDNESDAY…; filter Sunday–Saturday), **Start Date** (MM/DD/YYYY; date filter), **End Date**
  ("Ongoing" when empty; date filter), **Start Time**, **End Time** ("8:00 AM"), **Status** (green "Available" with
  event_available icon / red "Unavailable" with event_busy — `app-availability-list-status`; filter Available/Unavailable); sortable columns;
  refresh; pagination (5/10/25/50; the selector showed 5 while 7 rows were listed). The toolbar's date range
  is sent as `scheduleRange`.
- **Row menu (click a row)** *(observed)*: "Edit Availability", "Delete Availability", "Mark Unavailable" (or
  "Mark Available"; also offered for multi-select). Hidden when the user may not manage that provider.
  - Edit → drawer 9 (edit mode).
  - Delete → confirm "Delete Availability" — "Are you sure you want to delete this availability? This will remove
    all future availability slots for this schedule and may affect existing appointments." [Delete] →
    `DELETE /doctor-schedules/:id` → toast "Availability deleted successfully".
  - Mark Unavailable/Available → `PATCH /doctor-schedules/:id` {doctorId, isAvailable: !current, startDate,
    endDate, dayOfWeek, startTime, endTime, slotPrice} → success dialog "Availability marked as Unavailable
    successfully" (error "Failed to update availability status").
- **Kit:** `dataTable` + `status` + **NEW `contextMenu`** (row actions) / row action menu.

## 9. Set / Edit Availability drawer (`*-availability-form` + `availability-form-interface`)

- **Entry:** "Set availability" (today), grid right-click, drag selection (range pre-filled), Appointments page
  availability mode (all selected providers), click a block or row menu "Edit Availability" (edit mode).
- **Layout** *(observed )*: docked right drawer; title "Set
  Availability" / "Edit Availability"; optional chips "Applies to: <provider>, <provider>" (create for several
  providers); segmented tabs **Availability | Unavailability** (sets `isAvailable`; disabled until a provider is
  known); fields; footer **Delete** (edit only, red), **Cancel**, **Save & Close** (disabled until valid).
- **Fields:**

| Label | Control | Required | Validation / message | Options | Default | Notes |
|---|---|---|---|---|---|---|
| Start Date * | date picker | yes | "Start date is required"; create: "Availability cannot start in the past" (date before today, or today with start time before now) *(observed)* | min = today (create) | clicked date or today | label renders as "Start Date **" (double asterisk) |
| End Date | date picker | no | "End date cannot be before start date" *(observed)* | min = today (create) | **same as start date** (create) | empty = ongoing ("Ongoing" in list) |
| Days of week | 7 pill buttons SUN…SAT of the week containing the start date | yes (≥1) | "Please select at least one day of the week" / "Please select a day of the week" (toast on save) | – | auto: weekday of a single date; all weekdays covered by a start–end range | create: multi-select; edit: single; disabled until a provider is known |
| Start Time | time picker (placeholder "Select start time") | yes | "Start time is required", "Value isn't a valid time", "Value is too early" (before 8:00 AM) *(observed)*, "Value is too late" (after 11:00 PM) | 08:00–23:00 | drag start or empty | – |
| End Time | time picker ("Select end time") | yes | same set | 08:00–23:00 | drag end or empty | messages "End time must be at least 10 minutes after start time" / "…no more than 1 hour after start time" exist but are never triggered — a 9 AM–5 PM rule is accepted *(observed)* |
| Clinic | read-only text | – | – | rule's clinic | – | edit only |
| (slot price) | hidden | – | – | – | 30 | sent as `slotPrice` |

- **Save** *(from code)*: create → one rule per (provider × selected weekday) → `POST /doctor-schedules/batch`
  {schedules: [{doctorId, startDate "YYYY-MM-DD" (clinic tz), endDate?, dayOfWeek "MONDAY"…, startTime ISO, endTime ISO
  (clinic-local time on the start date converted to UTC), slotPrice, isAvailable}]} → toast "Successfully created N
  availability record(s)"; edit → `PATCH /doctor-schedules/:id` → "Availability updated successfully"; errors:
  "Please select a provider" and HTTP errors.
- **Delete** (edit) → confirm as in 8a.
- **UX notes:** the default End Date = Start Date silently creates a **one-day** rule; recurring weekly hours need
  the user to change/clear End Date; times are stored as instants anchored to the start date (DST-sensitive);
  provider is never shown inside the create form (only "Applies to" chips when several); the form edits one
  weekday per rule, so a weekly template is 5–7 separate rows.
- **Kit:** `dialog` side sheet, `tabs` (segmented), `field` date/time, `choice` multiple (weekday pills),
  `avatars` chips; SOLACE should model a **weekly template** element (see Reusable elements).

---

## 10. Clinic Holidays — Settings tab (`app-clinic-holidays`)

- **Route / entry:** `/dashboard/settings` (opens on `/dashboard/settings/roles`) → left settings nav → "Clinic
  Holidays". Not deep-linkable (`?tab=` only works for the "Custom Added …" tabs).
- **Roles:** **Super Admin only** (`isSuperAdmin`); RC/MA/HP do not get the tab *(observed tab lists)*.
- **Purpose:** declare clinic closures (full day) and partial-day closures, optionally yearly, per clinic.
- **Layout** *(observed )*: header "Clinic Holidays" + "Manage clinic closures
  and partial-day unavailable times." + primary "Add Holiday" (add icon); filter "Clinic" select ("All Clinics" + 57
  clinics); table card "Clinic Holidays" (search, "N records"); below, a "Calendar View" card: "‹ October 2026 ›",
  6×7 month grid, chips "Clinic Closed ⏎ <name>" (red, full day) or "<9:00 PM - 11:00 PM> ⏎ <name>" (orange,
  partial).
- **Table columns:** Holiday Name (sortable), Clinic, Date ("Fri, Aug 14, 2026", sortable), Type (Full Day /
  Partial Day), Time ("8:00 AM - 6:00 PM" or "-"), Repeat Yearly (Yes/No), Actions (⋯ → **Edit**, **Delete**;
  also on row click). Pagination 10 (5/10/25/50). Empty: "No holidays found".
- **API:** `GET /clinic-holidays/paginated?clinicId&searchString&page&per_page&sort&order` (sort "clinic" is sent
  as "clinic.name") → records {clinicHolidayId, clinicId, holidayName, dateInt (YYYYMMDD), holidayType, startTime
  "HH:mm", endTime, repeatYearly, notes, clinic{id,name}}; `GET /clinic-holidays?clinicId&dateFrom&dateTo`
  (preview, 42-day window); `GET /clinic?page=1&per_page=1000` (clinic names + time zones).
- **Delete:** confirm "Delete Holiday" — "Are you sure you want to delete "<name>"? This cannot be undone."
  [Cancel] [Delete] → `DELETE /clinic-holidays/:id` → reload table + preview (no toast).
- **UX notes:** lives deep in Settings, SA-only, although it changes front-desk behaviour daily; "All Clinics"
  table mixes clinics; the preview grid does not link to the rows.
- **Kit:** `pageHeader`, `filters` (clinic), `dataTable`, `calendar` (month preview with chips), **NEW
  `contextMenu`** (row actions).

### 10a. Create / Edit Holiday drawer (`app-clinic-holidays-form`)

| Label | Control | Required | Validation / message | Options | Default / notes |
|---|---|---|---|---|---|
| Clinic * | autocomplete over `/clinic` | yes | – | clinics | – ; the clinic's time zone drives "today" |
| Holiday Name * | text, placeholder "e.g. Independence Day" | yes | "e.g. Independence Day is required." — the message is built from the placeholder (wording bug) *(from code)* | – | – |
| Date * | date picker | yes | "Date is required." *(observed)*; "Holiday date cannot be in the past." *(observed)* | min = today (clinic tz) | – |
| Holiday Type * | select | yes | "Full Day is not available for today after the clinic day has started. Use Partial Day for remaining hours." | Full Day, Partial Day | Full Day; Full Day disabled for today after 08:00 with hint "The clinic day has already started — use Partial Day for the remaining hours." |
| Start Time * / End Time * | time pickers (Partial Day only) | yes | "Start time is required", "End time is required", "Value isn't a valid time", "Value is too early", "Value is too late"; "Partial Day requires an end time after the start time." *(observed)*; "Partial Day times must fall between 8:00 AM and 11:00 PM."; "Start time cannot be in the past." (today) | – | hint "Times are limited to clinic hours (8:00 AM - 11:00 PM)." |
| Repeat Yearly | slide toggle | no | – | – | off; hint "Recurs on the same month and day every year." |
| Notes | textarea (3 lines), "Add notes (optional)" | no | – | – | – |

- Cross-record checks (live, listed with an error icon under the form): "Conflicts with existing holiday:
  <name>." (any full day on the same occurrence) and "Time overlaps existing holiday: <name>." (partial vs
  partial overlap); yearly holidays match on month+day.
- Footer: Cancel, **Create** / **Update** (disabled until valid and no cross-check errors).
- Save → `POST /clinic-holidays` or `PATCH /clinic-holidays/:id` {clinicId, holidayName, date "YYYY-MM-DD",
  holidayType, startTime "HH:mm"|null, endTime|null, repeatYearly, notes|null}.

### How holidays affect scheduling *(from code + observed)*

- Calendar (week/day): red/orange blocks over the closed hours; **free-slot cells are not drawn** inside holiday
  windows; month view shows chips.
- Booking drawer, reschedule grid and the public reschedule page **still offer** slots inside holidays, marked
  with a warning icon and the holiday text; choosing one asks for confirmation ("Clinic Holiday" Yes/No) in the
  drawer and the public page, and shows a warning banner in the reschedule confirm. So holidays are a **soft
  block**.
- Existing appointments on a newly declared holiday are not moved or flagged.
- Holiday labels: full day "Clinic Holiday - <name>"; partial "Clinic closed - <name>, 9:00 PM - 11:00 PM".

---

## 11. Appointment & service state transitions — Settings tab (log)

- **Route / entry:** `/dashboard/settings` → "Appointment & service state transitions".
- **Roles:** `SETTINGS_TAB_APPOINTMENT_STATE_TRANSITIONS` → RC, MA, HP (+SA). Observed for SA, RC, HP.
- **What it really is:** a **read-only audit log** of state changes (not a rules editor). The allowed transitions
  themselves are not configurable in the UI; they arrive with the signed-in user (`serviceInstanceTransitions`,
  per role — see Flows).
- **Layout** *(observed )*: title + "Refresh" button; table with search,
  "19202 records", columns: **Service / appointment name** (service, else appointment service, else reason),
  **Patient Name**, **MRT No** (format `AAA-0000000`), **Service Instance #** (zero-padded, e.g. "04783"),
  **Service From** / **Service To** (filter: Empty, NEW, CONFIRMED, DECLINED, IN_PROGRESS, COMPLETE, CANCEL,
  CLOSED, ERROR), **Appt from** / **Appt to** (NEW, CANCELED …), **Reason**, **Transition Time**
  ("10/29/2026, 1:07 AM"; date-range filter, sent as clinic-day `start_date`/`end_date`). Page sizes
  5/10/25/50/100; empty "No state transitions found"; no row actions (the context menu returns no items; code for
  view/edit/delete stubs exists but is unreachable).
- **API:** `GET /appointment-service-instance-state-transition?page&per_page&searchString&sort&order&filters` →
  records {fromState, toState, appointmentFromState, appointmentToState, reason, transitionTimestamp,
  serviceInstance{serviceNumber, service{name}, visit{patient{hospitalNo, user{fullName}}}}, appointment{reasonOfVisit,
  service{name}, patient{…}}}.
- **Kit:** `dataTable` + `filters` + `status` (state badges) — or **NEW `activityTimeline`** per record.

---

## 12. Patient e-mail action pages (public)

- **Route / entry:** links e-mailed to patients: `/actions/appointment/cancel?token=…` and
  `/actions/appointment/reschedule?token=…`. No sign-in; requests carry `X-Timezone` and `x-clinic-id` of the
  appointment's clinic.
- **Without a token** *(observed, anonymous browser)*: immediate redirect to `/actions/appointment/summary` showing
  a centred card on a soft gradient: **"Appointment Link Invalid"** — "This appointment link is invalid. Please
  contact your clinic for help with this appointment." With a made-up token the validation call fails (here it was
  stopped by the look-only guard) and the same card appears; a server answer with `blockType: INVALID_LINK` shows
  the same title plus the clinic's contact line *(from code)*. Opening
  `/actions/appointment/summary` directly (no state) redirects to the sign-in page.
- **With a valid token** *(from code)*: `GET /actions/email?token=` → {appointmentId, date, action
  (cancel|reschedule), actionAllowed, blockedReason, blockType (EXPIRED_LINK, INVALID_LINK, …), appointmentStatus,
  clinic{id,name,timezone,phoneNumber,address}, doctor{doctorId,name}, service{serviceId,name,duration}, duration,
  inPerson, modeOfPayment, reasonOfVisit, patient{firstName,lastName,suffix,email,phoneNumber}, selectedSlot,
  doctorScheduleId}.
  - Page title "Cancel Appointment" / "Reschedule Appointment" / "Manage Appointment"; "Loading appointment..."
    spinner; info box "Appointment Date & Time" (+ "Status" with the blocked reason).
  - Read-only form: Select Clinic *, Select Provider * (**editable for reschedule**, list from
    `/public/clinics/:id/providers`), Select Service *, Appointment Type * (In Person/Telehealth), Mode of Payment,
    Reason of Visit, First Name *, Last Name *, Suffix, Email *, Phone Number *.
  - Reschedule: slot selector for the provider's week (`/public/clinics/:c/providers/:d/schedules`,
    `/appointments?weekStart&schedulingStatus=scheduled`, `/public/clinics/:c/holidays`), **double booking not
    allowed** ("This time slot is already booked. Please select a different time slot."); button "Reschedule
    Appointment" → no slot: "Please select a new available slot."; same time: "Please select a different
    date/time"; then the Reschedule confirm (4a, 560 px, clinic time zone) → `POST /actions/email/perform` {token,
    date, doctorScheduleId, reason} → toast "Appointment rescheduled successfully." → summary.
  - Cancel: the reason dialog opens automatically ("Cancel Appointment", "Cancellation Reason *", "Enter
    cancellation reason...", "Cancellation reason is required.", Close / Cancel Appointment) → `POST
    /actions/email/perform` {token, reason} → "Appointment cancelled successfully." → summary.
  - Blocked link → summary with title "Appointment Cannot Be Cancelled" / "Appointment Cannot Be Rescheduled"
    (expired), "Appointment Link Invalid", "Appointment Already Cancelled" or "Appointment Cannot Be Changed",
    subtitle with "<reason> Please contact your clinic (<clinic> | <phone> | <address>) for help…".

### 12a. Appointment summary (`/actions/appointment/summary`)

- Card: title + subtitle from the previous step ("Appointment Rescheduled!" — "Your appointment has been
  successfully rescheduled. An updated confirmation email has been sent."; "Appointment Cancelled" — "Your
  appointment has been successfully cancelled. A cancellation confirmation email has been sent."), then
  "Appointment Details": Service, Provider, Selected Slot ("<date>, 9:00 AM - 9:30 AM (<tz>)"), Appointment Type
  ("Walk In" / "Telehealth"), Payment Mode, Reason for Visit (each with an icon; "N/A" when missing). Provider name
  fallback via `GET /public/clinics/:id/providers?searchString=&page=1&per_page=1000`. The state is one-shot (lost
  on refresh).
- **Kit:** `pageHeader` centered + `facts` + `emptyState` (invalid link); form = `field`s read-only + **NEW
  `slotPicker`**.

---

## 13. Select Booked Appointment (Encounter form) and date mismatch

- **Entry:** Encounter (visit) form → "Services" section → **"Add Booked Appointment"** (calendar icon; disabled
  until a patient is selected, tooltip "View Mode" when read-only; error "Please select a patient first").
- **Dialog "Select Booked Appointment"** (600 px): list "Upcoming Appointments" from `GET
  /appointments/appointments-for-patient?patientId&upcoming=true&page=1&per_page=50` (+ `GET
  /service-instance/visit/:visitId` for appointments already linked); each item: date/time (or a clock icon and
  "Waiting List"), "Dr. <first> <last>", "Service: <name>" or "Service: No service specified", badge "Waiting List"
  / "Scheduled", and "Encounter is added" (disabled, not-allowed cursor) when it already has a service instance.
  States: "Patient ID is required to load appointments", error "Failed to load appointments and service
  instances" + "Try Again", empty "No upcoming appointments found". Footer "Cancel". Picking an item opens the
  add-service dialog pre-filled from the appointment (Encounters group).
- **"Add to a different encounter date?"** (480 px, cannot close by backdrop): "This appointment is on a different
  date than the encounter you're adding it to.", cards **Appointment date** (e.g. "17 Aug 2026") and **Encounter
  date**, summary line (service, time · provider), note "Adding it will link the appointment to the <date>
  encounter.", buttons "Cancel" / "Confirm and add".
- **Kit:** `dialog` + `card` list (selectable, disabled state) + `status`; date-mismatch = `dialog` with two
  `facts` tiles.

## 14. Seed Appointments (developer tool, look only)

- Dialog "Seed Appointments" — "Configure appointment generation options"; checkboxes "Generate Random
  Appointment States" ("Create appointments with varied statuses (New, Confirmed, Completed, etc.)"), "Generate
  Random Payment States" ("Assign different payment statuses to appointments"), "Generate Cash Amounts" ("Add
  random payment amounts to appointments"); buttons Cancel / Seed Appointments. Host: a "Visit Notes" settings panel
  ("Seed Patients" → "Seed Appointments", "Seeding Appointments...") that patches visit-note settings
  (seededAppointmnetsCount + 1, AppointmentsDateStart = today, AppointmentsDateEnd = +7 days, options). The tab is
  **not in the current settings tab list** → unreachable. SOLACE: replace with seed scripts/fixtures, not UI.

---

## Flows

### F1. Appointment status — stored field `appointmentStatus`

Only three values exist *(from code: enum NEW, NO_SHOW, CANCELED; labels "New Appointment", "No Show",
"Cancelled")*. "Booked / Checked-in / In progress / Completed" are **not** appointment statuses — they come from
the linked visit (service instance), see F2/F3.

```mermaid
stateDiagram-v2
    [*] --> NEW : Book (drawer Save & Confirm) / waiting-list add · APPOINTMENT_CREATE
    NEW --> NEW : Reschedule (PATCH /appointments/∶id/reschedule, reason required) · guard∶ display status Booked and visit note not finalised
    NEW --> CANCELED : Cancel with note (staff, PATCH status)  · or patient e-mail link (POST /actions/email/perform) · guard∶ Booked, or Checked-In with visit not Complete/Closed
    NEW --> NO_SHOW : action "noShowAppointment" (code only, no button today)
    CANCELED --> [*]
    NO_SHOW --> [*]
```

### F2. Display status on calendar, legend and hover card (derived, not stored)

```mermaid
stateDiagram-v2
    state "Booked (blue)" as Booked
    state "Checked-In (green)" as CheckedIn
    state "No-show (red)" as NoShow
    state "Cancelled (grey, struck)" as Cancelled
    [*] --> Booked : appointment NEW, no visit, date today or later
    Booked --> CheckedIn : a visit / service instance is created for it (Encounters)
    Booked --> NoShow : clinic day passes without a visit (implicit) or status NO_SHOW
    Booked --> Cancelled : status CANCELED
    CheckedIn --> Cancelled : cancel allowed while visit not COMPLETE/CLOSED
    note right of CheckedIn : list view still shows "New Appointment" · green pulsing dot when the visit is IN_PROGRESS
    note right of Booked : "rescheduled" stripe when hasRescheduleHistory
```

### F3. Visit (service instance) state machine — allowed moves per role *(from the session payload)*

The appointment becomes "Checked-In" when its visit exists; the visit then follows this machine (operated from
Encounters/Services). Allowed transitions are delivered per user as `serviceInstanceTransitions`:

| From → To | SA | RC | MA | HP |
|---|---|---|---|---|
| NEW → CONFIRMED | ✓ | ✓ | ✓ | ✓ |
| NEW → DECLINED | ✓ | ✓ | – | ✓ |
| NEW → CANCEL | ✓ | ✓ | – | ✓ |
| NEW → ERROR | ✓ | ✓ | – | – |
| CONFIRMED → NEW | ✓ | ✓ | – | – |
| CONFIRMED → IN_PROGRESS | ✓ | ✓ | ✓ | ✓ |
| CONFIRMED → CLOSED | ✓ | – | ✓ | – |
| CONFIRMED → CANCEL | ✓ | ✓ | – | ✓ |
| CONFIRMED → ERROR | ✓ | ✓ | – | – |
| IN_PROGRESS → COMPLETE | ✓ | ✓ | ✓ | ✓ |
| IN_PROGRESS → CLOSED | ✓ | ✓ | – | – |
| IN_PROGRESS → CANCEL | ✓ | ✓ | ✓ | ✓ |
| IN_PROGRESS → ERROR | ✓ | ✓ | – | – |
| COMPLETE → CLOSED | ✓ | ✓ | – | – |
| DECLINED → NEW | ✓ | ✓ | – | – |

```mermaid
stateDiagram-v2
    [*] --> NEW
    NEW --> CONFIRMED : all roles
    NEW --> DECLINED : SA RC HP
    NEW --> CANCEL : SA RC HP
    NEW --> ERROR : SA RC
    DECLINED --> NEW : SA RC
    CONFIRMED --> NEW : SA RC
    CONFIRMED --> IN_PROGRESS : all roles
    CONFIRMED --> CLOSED : SA MA
    CONFIRMED --> CANCEL : SA RC HP
    CONFIRMED --> ERROR : SA RC
    IN_PROGRESS --> COMPLETE : all roles
    IN_PROGRESS --> CLOSED : SA RC
    IN_PROGRESS --> CANCEL : all roles
    IN_PROGRESS --> ERROR : SA RC
    COMPLETE --> CLOSED : SA RC
    CANCEL --> [*]
    ERROR --> [*]
    CLOSED --> [*]
```

Groups used by the UI *(from code)*: cancelled-like = CANCEL, DECLINED, ERROR; done = COMPLETE, CLOSED; active =
CONFIRMED, IN_PROGRESS. Every move is written to the transition log (screen 11) with the appointment's own
from/to status.

### F4. Payment status on the appointment (`paymentStatus`, labels from code; moves owned by Billing — *inferred*)

```mermaid
stateDiagram-v2
    state "Payment Pending (START)" as START
    state "Cash Partially Received" as CPR
    state "Cash Payment Cleared" as CPC
    state "Insurance Verified" as IV
    state "Billed to Insurance" as BILLED
    state "Payment Cleared" as PC
    state "Claim Declined" as CD
    state "Billing Error" as BE
    [*] --> START
    START --> CPR : partial cash payment
    CPR --> CPC : remaining cash paid
    START --> CPC : full cash payment
    START --> IV : insurance verified
    IV --> BILLED : claim generated (POST /appointments/∶id/generate-claim)
    BILLED --> PC : payer pays
    BILLED --> CD : payer declines
    BILLED --> BE : submission error
```

### F5. Book an appointment

```mermaid
flowchart TD
    A[Appointments page] -->|select providers| B[Calendar loads schedules, appointments, holidays, ghosts]
    B -->|pick a Service filter| C[Free green cells appear]
    C -->|click free cell| D[Book drawer: provider, date, time pre-filled]
    B -->|Book appointment / right-click Book Appointment| D
    D --> E{Existing patient?}
    E -->|search + pick| F[Name/phone locked; no-show risk + last seen shown]
    E -->|no| G[Type First/Last/Email/Phone]
    F --> H[Provider + Service: duration = service duration]
    G --> H
    H --> I[Slot selector: week strip, free/taken slots]
    I -->|slot on holiday| J{Confirm 'Clinic Holiday'?}
    J -->|No| I
    J -->|Yes| K[Slot chosen]
    I -->|taken slot| K2[Double-booking info shown] --> K
    I --> K
    K --> L[Visit type In Person/Telehealth, Payment Self Pay/Insurance, Reason]
    L -->|Save & Confirm| M{New patient?}
    M -->|yes, needs PATIENTS_CREATE_PATIENT| N[POST /patients] --> O
    M -->|no| O[POST /appointments with insurance snapshot + doctorScheduleId]
    O -->|ok| P[Toast 'Appointment created successfully'; drawer closes; calendar reloads]
    O -->|error| Q[HTTP error shown; drawer closes]
```

### F6. Reschedule (staff) and patient self-service

```mermaid
flowchart TD
    A[Hover card] -->|Reschedule enabled: Booked & note not finalised| B[Reschedule dialog: month x hours grid]
    B -->|change month / provider| B
    B -->|pick slot| C{valid?}
    C -->|past| E1[Cannot reschedule to a past date/time]
    C -->|same slot same provider| E2[Please select a different date/time]
    C -->|no availability rule| E3[Slot is missing schedule information]
    C -->|ok| D[Confirm: From → To, double-booking / holiday banners, reason required max 500]
    D -->|Confirm Reschedule| F[PATCH /appointments/:id/reschedule]
    F --> G[Toast; dialogs close; old slot shows 'Moved to ...' ghost; History gets an entry]
    P[Patient e-mail link /actions/appointment/reschedule?token] --> Q[GET /actions/email?token]
    Q -->|invalid| R[Summary: Appointment Link Invalid]
    Q -->|blocked / expired / already cancelled| S[Summary with reason + clinic contact]
    Q -->|allowed| T[Read-only form + provider choice + slot picker, no double booking]
    T --> D2[Same confirm dialog] --> U[POST /actions/email/perform] --> V[Summary: Appointment Rescheduled!]
```

### F7. Cancel (staff and patient)

```mermaid
flowchart LR
    A[Hover card Cancel] -->|enabled: Booked, or Checked-In with visit not complete| B[Cancel dialog: note required, max 1000]
    B -->|Close| X[nothing]
    B -->|Cancel Appointment| C[PATCH /appointments/:id status CANCELED + reason]
    C --> D[Toast 'Appointment status updated successfully'; card greys out; cancellation history entry]
    E[Patient e-mail cancel link] -->|allowed| F[Reason dialog opens automatically] --> G[POST /actions/email/perform] --> H[Summary: Appointment Cancelled]
```

### F8. Availability and holidays → bookable slots

```mermaid
flowchart TD
    R[Weekly rules per provider: dayOfWeek, start-end time, start/end date, available or not] --> S[Rules for the date, in creation order]
    S --> T[Union available windows, subtract unavailable windows]
    H[Clinic holidays: full day or partial, optional yearly] --> U
    T --> U[Subtract holiday windows - calendar free cells only]
    A[Existing appointments, not cancelled / no-show] --> V
    U --> V[Cut into slots of service duration; drop past slots]
    V --> W[Calendar: green free cells]
    T --> X[Drawer / reschedule / public page: all slots, holiday slots flagged + confirm, taken slots tinted by density]
```

### F9. Manage availability

```mermaid
flowchart TD
    A[Availability page] -->|select provider| B[Week blocks / list]
    B -->|Set availability / drag / right-click| C[Set Availability drawer]
    B -->|click block / row Edit| D[Edit Availability drawer]
    C -->|Availability or Unavailability tab, dates, weekday pills, times| E[Save & Close → POST /doctor-schedules/batch one row per provider x weekday]
    D --> F[Save & Close → PATCH /doctor-schedules/:id]
    D -->|Delete| G[Confirm → DELETE /doctor-schedules/:id]
    B -->|row Mark Unavailable/Available| H[PATCH isAvailable toggle]
```

### F10. Clinic holiday

```mermaid
flowchart LR
    A[Settings > Clinic Holidays SA only] --> B[Add Holiday drawer]
    B --> C{checks}
    C -->|past date / full day today after 8 AM / bad partial times / conflict / overlap| B
    C -->|ok| D[POST /clinic-holidays]
    D --> E[Calendar: holiday blocks, free cells removed; booking still possible after confirm]
```

### F11. Appointment notes

```mermaid
flowchart LR
    A[Hover card Notes / sticky icon] --> B[Notes dialog]
    B -->|APPOINTMENT_NOTES_ACCESS: type + Add| C[POST /appointment-notes]
    B -->|Resolve| D[PATCH isResolved true]
    C --> E[hasActiveNotes → sticky icon + count on card]
    D --> E
```

---

## Entities

### Appointment *(API `/appointments`)*

| Field | Type | Required | Enum / format | Relation / notes |
|---|---|---|---|---|
| id | uuid | yes | | |
| date | ISO datetime | yes | start instant; for waiting-list entries a day | in clinic time zone on screen |
| duration | int (minutes) | yes | observed 10–250 (mostly 10, 30) | from service duration or slot |
| appointmentStatus | enum | yes | NEW, NO_SHOW, CANCELED | F1 |
| paymentStatus | enum | yes | START, CASH_PARTIALLY_RECEIVED, CASH_PAYMENT_CLEARED, INSURANCE_VERIFIED, BILLED, PAYMENT_CLEARED, BILLING_ERROR, CLAIM_DECLINED | F4 |
| modeOfPayment | enum | yes | SELF_PAY, INSURANCE | "Payment" radio |
| visitType | enum | – | FIRST_VISIT, FOLLOW_UP | server-derived (no form field) |
| inPerson | bool (write) / `soapNote.inPerson` (read) | yes | true = In Person, false = Telehealth | default true |
| isWaitingList | bool | yes | | waiting list entry (no time) |
| isConfirmed | bool | – | | never shown in UI (open question) |
| patientType | enum | – | NEW (observed) | |
| reasonOfVisit | text | – | "N/A" when empty | chief complaint |
| notes | text | – | null in data | not edited by the UI |
| insuranceInfoSnapshot | JSON text | – | array of active insurance policies at booking | |
| patientId / patient | uuid / object | yes | patient {patientId, hospitalNo `AAA-0000000`, user{…}, insuranceStatus INSURED/UNINSURED, insuranceHistory[], lastSeenProvider{doctorId, displayName, isActive, lastSeenDateInt}} | Patient |
| doctorId / doctor | uuid / object | yes | {doctorId, specialization, user{…}} | Provider |
| serviceId / service | uuid / object | yes (book) | {serviceId, name, price, serviceType CONSULTATION, duration} | Service |
| serviceInstance | object | – | {serviceInstanceId, serviceInstanceState, service} | Visit (Encounters); drives "Checked-In" |
| soapNote | object | – | {soapNoteId, inPerson, soapNoteState} | Visit note; finalised blocks reschedule |
| doctorScheduleId | uuid | – | | Availability rule |
| clinicId | uuid (write) | – | | Clinic |
| resourceId | uuid | – | always null | unused (room/resource never implemented) |
| payments | array | – | | Billing |
| hasActiveNotes / activeNotesCount | bool / int | – | | Notes |
| hasRescheduleHistory | bool | – | | "rescheduled" stripe |
| smsConsent, termsAndConditionsConsent | bool (write) | – | | sent when present |
| createdAt / updatedAt | datetime | yes | | stacking order |

### Availability rule — DoctorSchedule *(API `/doctor-schedules`)*

| Field | Type | Required | Enum / format | Notes |
|---|---|---|---|---|
| id | uuid | yes | | |
| doctorId | uuid | yes | | Provider |
| clinicId | uuid | yes (server) | | rule applies only in that clinic |
| dayOfWeek | enum | yes | SUNDAY … SATURDAY | one weekday per rule |
| startTime / endTime | ISO datetime | yes | instant on the start date (time-of-day in clinic tz) | UI limits 08:00–23:00; overnight supported in engine |
| startDate | date | yes | YYYY-MM-DD | not in the past on create |
| endDate | date | no | ≥ startDate; empty = ongoing | default = startDate in the form |
| isAvailable | bool | yes | true = Availability, false = Unavailability | |
| slotPrice | number | – | default 30 | hidden |
| createdAt | datetime | yes | | rule precedence |

### Clinic holiday *(API `/clinic-holidays`)*

| Field | Type | Required | Enum / format | Notes |
|---|---|---|---|---|
| clinicHolidayId | uuid | yes | | |
| clinicId / clinic | uuid / {id,name} | yes | | |
| holidayName | text | yes | | |
| dateInt (read) / date (write) | int YYYYMMDD / YYYY-MM-DD | yes | not in the past | |
| holidayType | enum | yes | FULL_DAY, PARTIAL_DAY | |
| startTime / endTime | "HH:mm" | partial only | 08:00–23:00, end > start | |
| repeatYearly | bool | – | | matches month + day every year |
| notes | text | – | | |

### Other entities

| Entity | Fields | Source |
|---|---|---|
| AppointmentNote | appointmentNotesId, appointmentId, note, notesReviewerName, isResolved, createdAt | `/appointment-notes` |
| RescheduleHistoryEntry | id, previousDateTime, newDateTime, previousDoctorFullName, newDoctorFullName, reason, rescheduledByFullName, createdAt, fromWaitingList | `/appointments/:id/reschedule-history` |
| CancellationHistoryEntry | id, appointmentFromState, appointmentToState, reason, cancelledAt, cancelledByFullName | `/appointments/:id/cancellation-history` |
| ReschedulePlaceholder | appointment (full), originalDate, fromDoctorId, fromDoctorName | `/appointments/reschedule-placeholders` |
| StateTransition (log) | transitionId, fromState/toState (visit states), appointmentFromState/appointmentToState, reason, transitionTimestamp, serviceInstance{serviceNumber, service, visit.patient}, appointment{reasonOfVisit, service, patient} | `/appointment-service-instance-state-transition` |
| NoShowRisk | level (none, low, moderate, high), tooltip text | `/appointments/patient/:id/no-show-risk` |
| Provider (doctor) | doctorId, specialization, user{userId, firstName, lastName, fullName, email, phoneNumber}; (`slotDuration` referenced by the UI but not returned) | `/doctors` |
| Consultation service | serviceId, name, price, serviceType CONSULTATION, description, duration, consultSubType (WELL_VISIT, SICK_VISIT), isTestService, cptCodeId, cptCodes[] | `/service?serviceType=CONSULTATION` |
| Waiting-list count | number[7] (Sun–Sat) per provider for a week | `/appointments/waiting-list/count[/batch]` |
| Monthly availability (unused by UI) | doctor{doctorId,name}, month, year, dailyAvailabilities[{date, dayOfWeek, slots[], hasAvailability, availableCount, bookedCount, appointmentsCount}], totalAvailableSlots, totalBookedSlots | `/doctor-schedules/monthly-availability` |
| Daily availability (unused by UI) | doctor, slotDuration, date, dayOfWeek, slots[], hasAvailability, availableCount, bookedCount | `/doctor-schedules/availability/daily` (`/daily-availability` returns 404) |
| E-mail action | see screen 12 | `/actions/email` |
| Public clinic | id, name, timezone (57 clinics) | `/public/clinics` |

---

## Reusable elements

### NEW `resourceScheduler` (extends kit `calendar`)

- **Purpose:** the time grid of the Appointments and Availability pages, the reschedule grid and any future
  rooms/equipment scheduling; one element for "events on resources over time" with an editable availability layer.
- **Relation to `calendar`:** reuses `calendar`'s date maths, range selection, legend, booked/blocked day
  states and its **host mode** (select a run → block/open; bookings drawn as bars that open a record), but adds
  time-of-day rows, resource columns and per-event layout. `calendar` stays the month/date picker; the scheduler
  is the day/week/month planner.
- **Key props:** `resources[]` {id, label, avatar/colour}; `events` source (start, end, resourceId, status, title,
  subtitle, icons, flags: cancelled/ghost/past); `availability` source (per resource weekly rules + exceptions,
  available/unavailable); `blackouts` (holidays: full/partial, label, tone); `view` day | week | workWeek | month |
  resourceDay (columns = resources) | timeline (rows = resources/days, columns = hours — the reschedule layout);
  `slotMinutes` (5/10/15/30), `snapMinutes`, `visibleHours` (default from data, not hard-coded), `timeZone`
  (clinic), `now` line; `density` colouring for overlaps; `maxStack` before collapsing to "+N"; `readOnly`.
- **Interactions:** click free slot → `onSlotSelect(resource, start, end)`; drag-create / move / resize events
  and availability blocks with snap and conflict highlighting (`onEventChange`, `onAvailabilityChange`);
  right-click / long-press / ⋯ → `contextMenu`; hover / focus / tap → `hoverCard`; overlap groups → stack then
  "+N" popover; month cell "+N more" → day list; "Open day view".
- **States:** loading skeleton per range; empty (no resource chosen: guidance to pick one); no availability
  (explain why no slots: no service duration / no rules / holiday); past (dimmed); read-only.
- **Accessibility:** grid roles (`role=grid`, rows = time, cells focusable), arrow keys move by slot / day,
  Enter opens, Shift+arrows extend a selection, Delete on a selected availability block asks to remove, Escape
  closes popovers; every event has an accessible name ("Patient initials, 9:00–9:30, Booked, In person"); colour
  never the only cue (icons/patterns for cancelled, ghost, no-show); visible focus ring; reduced-motion respect;
  touch: tap = open hover card, long-press = context menu.
- **Variants:** appointments mode, availability-editing mode (blocks + drag), combined (overlay with scrim),
  compact/mobile agenda list.
- **Behaviour details to keep from the reference app:** overlap groups = connected sets of overlapping events;
  up to `maxStack` (2) drawn side-by-side/offset, more collapse into a "+N" card listing all; cancelled events and
  "moved from here" ghosts render behind active ones; past events dimmed; per-event status classes + a
  "rescheduled" marker; free time drawn as clickable "gap" cells only when a duration is known; blackout windows
  remove gaps but not existing events; drag-create snaps to 5 min, cannot start inside an existing block and stops
  at the next one; today accepts input only from "now" rounded up.
- **Improve on it:** drag-to-move/resize **appointments** (today only availability is draggable) with the
  `reasonDialog` for reschedules; working-hours aware `visibleHours`; column virtualisation and grouping when many
  resources are selected (79 providers made the day view unusable); range-based incremental loading with a visible
  loading state per range; touch support; one source of truth for time zone (clinic) with the zone shown.
- **Reuse:** SOLACE appointments, provider availability, room/equipment booking, telehealth sessions, staff
  rota; other apps: VOLT classes, EMBER seatings, FOUNDRY desks/rooms, HAVEN host calendar.

### NEW `slotPicker`

- **Purpose:** choose one slot from computed availability (booking drawer, public reschedule, patient portal).
- **Props:** `days` window (week strip with prev/next, min date), `slots` [{start, end, status free/taken,
  count, density, holiday label}], `allowDoubleBooking`, `selected`, `loading`, prompts for "no service" / "no
  slots", time zone label.
- **States:** loading, empty (two messages), holiday warning rows, double-booking info, disabled (view mode).
- **A11y:** radio-group semantics for slots, day buttons with full date labels, density explained in text.
- **Reuse:** any booking flow (classes, tables, rooms).

### NEW `periodNavigator`

- **Purpose:** ‹ label › + date picker + Today + granularity toggle (Day/Week/Month) — the scheduling header and,
  with presets (1W, 1M, 3M, 6M, 1Y, All, Custom range), the dashboards' `app-date-range-picker`.
- **Props:** `value` (date or range), `granularity`, `presets`, `allowAll`, `timeZone`, `min/max`.
- **Rules:** "Today" must not change granularity silently; label formats per granularity ("10/25/26 – 10/31/26",
  "Today, 10/29/26", "October 2026").
- **Reuse:** scheduling, availability, reports, dashboards, audit logs.

### NEW `entityMultiPicker` (provider multi-select)

- **Purpose:** pick 1..n related records with avatars and colours; shows selected as removable chips.
- **Props:** `source` (entity + search), `min` (1 here), `max`, `selectAll`, `colourBy` (stable hash), `persistKey`
  (per user + context, e.g. clinic), `groupBy` (specialty), `chips` collapse "+N" when many.
- **States:** none selected (CTA), searching, no results "No providers found", last item locked.
- **A11y:** listbox with checkboxes, type-ahead, chip remove buttons with labels.
- **Extends:** kit `combobox` (multiple) + `avatars`.
- **Reuse:** provider filters everywhere (encounters, reports), staff assignment, room selection.

### NEW `statusLegend`

- **Purpose:** tone dots + label + count per status for the visible range, with an optional breakdown tooltip
  ("As scheduled / Rescheduled") and click-to-filter.
- **Props:** `items` [{status, label, tone, count, breakdown}], `selectable`.
- **Reuse:** scheduling, encounters, orders, any board with status colours. Built on kit `status`.

### NEW `hoverCard`

- **Purpose:** anchored preview of a record with header (avatar, title, status pills), `facts`, banner slot and
  an action bar; opens on hover (delay ~200 ms, switch 350 ms, close 275 ms), **and** on click/tap/focus; pins
  on click.
- **Props:** `anchor`, `placement` (auto flip, beside a column), `width`, `actions` [{label, icon, enabled,
  reason-when-disabled, permission}], `content`.
- **A11y:** `role=dialog` (non-modal), focus moves in on keyboard open, Escape closes, disabled actions explain
  why (tooltip).
- **Reuse:** appointment cards and rows, patient chips, order rows.

### NEW `contextMenu`

- **Purpose:** right-click / long-press / ⋯ menus (grid context menu, row actions).
- **Props:** `items` [{label, icon, action, disabled, shortcut, divider, submenu, showOnMultiSelect, tone}],
  position (pointer or anchor, flips at viewport edges).
- **A11y:** `role=menu`/`menuitem`, arrow keys, Enter, Escape, type-ahead, shortcuts shown.
- **Source pattern:** `app-context-menu` already supports items, dividers, submenus, shortcuts and keyboard
  navigation; the scheduling grid menu does not use it (plain buttons).
- **Reuse:** every `dataTable` row, scheduler cells, file lists.

### NEW `activityTimeline`

- **Purpose:** ordered history entries "From → To", actor, time, reason (reschedule/cancellation history,
  transition log per record).
- **Props:** `items` [{from, to, actor, at, reason, kind}], tabs/grouping by kind, empty text.
- **Reuse:** audit trails, order/encounter history, claim history.

### NEW `reasonDialog` (preset of kit `dialog`)

- **Purpose:** confirm a consequential change with a required reason: title, question, optional "From → To"
  summary and warning banners (double booking, holiday), textarea with counter (max n), tone (destructive),
  confirm/cancel labels that never read alike ("Keep appointment" vs "Cancel appointment").
- **Reuse:** cancel, reschedule, delete availability, void/decline anywhere.

### Kit elements used as-is

| Piece | Kit element |
|---|---|
| Page header band with actions | `pageHeader` |
| Calendar/List and Day/Week/Month toggles, history tabs, Availability/Unavailability tabs | `tabs` (segmented) |
| Drawers (book, availability, holiday) and dialogs | `dialog` (side sheet / modal / full screen on phones) |
| All form inputs, date/time pickers, phone with country code | `field` |
| Patient / provider / service pickers | `combobox` |
| Visit type, payment, weekday pills | `choice` / `multiple` |
| Status pills (BOOKED, CHECKED-IN, Available …) | `status` |
| Hover card facts, summary page details | `facts` |
| List views (appointments, availability, holidays, transition log) | `dataTable` + `pagination` + `filters` |
| Empty and invalid-link states | `emptyState` |
| Provider chips / avatars | `avatar` / `avatars` |
| Notes list | `thread` (simple list mode) |
| No-show risk icon | `status` with icon + tooltip tone |
| Holiday month preview | `calendar` (month with chips) |
| Top/side navigation dropdowns (`app-hover-menu`) | `siteHeader` menus |

---

## Open questions

1. **"Book appointment" and "Reschedule" buttons** were not clicked: the look-only guard swallows clicks on
   controls whose text contains "book"/"reschedule". The Book drawer was opened from a free slot instead (same
   component; fields, validation messages and Cancel observed); the Reschedule dialog and its confirm are
   described from code only. The patient search was not exercised with real names (no personal data captured).
2. **Waiting list:** data and APIs exist (192 of 1,000 sampled appointments are waiting-list entries) but no
   current control opens "Add to Waiting List"; the header count badges are switched off. Intended feature or
   remnant?
3. **No-show:** no UI sets `NO_SHOW`; the calendar derives "No-show" for past appointments without a visit. Is
   NO_SHOW written by a server job? Should SOLACE store it?
4. **`isConfirmed`** is returned but never shown; in code it is only written by the unreachable "Edit Insurance"
   drawer (insurance confirmation?). E-mail/SMS confirmations and reminders and their triggers are server-side and
   were not visible.
5. **Own-provider-only mode** (no `APPOINTMENT_MANAGE_ALL_PROVIDERS`) could not be reproduced: all three non-SA
   test roles have the permission.
6. **Telehealth:** the appointment only stores in-person vs telehealth; no meeting link field in scheduling (a
   "copy patient meeting link" lives in the Encounter dialog). **Recurring appointments** do not exist.
7. **Counts differ between roles** for the same week and providers (SA saw 18 cards / No-show 5; RC, MA, HP saw
   16 / 4 minutes later) — live data changing, or role-dependent visibility of reschedule placeholders? Not
   resolved.
8. **Slow server:** month/week navigation sometimes showed empty grids for several seconds before data arrived
   (no loading cue). Holiday blocks in the week view were therefore only seen in month view; week-view rendering is
   from code.
9. **Mis-wired / dead code worth not copying:** unused `clampToOwnProvider`, `openAddAppointmentDialog`,
   `history.state.setAvailabilityDate`, 10–60-minute availability rules, hide-empty-rows option, `/doctor-schedules/
   daily-availability` (404), `monthly-availability` (unused), Visit-Notes settings panel hosting the seed tool.
10. Note: during the session the app chrome switched from a top navigation bar to a vertical icon rail (a
    server-side UI preference, `navbarOrientation`); not caused by this exploration (all writes are blocked).

