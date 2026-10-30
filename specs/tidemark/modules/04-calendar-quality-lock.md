# Module 04 — Calendar, Data quality, Attendance lock

> Part of the TIDEMARK spec. Written from the reference app's source (web `apps/web/src`, API `apps/api/src/modules`)
> and a look-only browser exploration of the running app. *observed* = seen in the exploration, *(from code)* = read
> in the source, *(inferred)* = a deduction not exercised. No real names, dates of real events, counts or company
> wording are reproduced; the reference product is called "the reference app".

## Purpose & users

Three admin-owned controls that every hour figure in the product depends on, plus the enforcement surface employees
meet when they fall behind.

| Screen | Question it answers | Admin | Employee |
|---|---|---|---|
| `/calendar` | Which days are working days, which are holidays, and how many minutes is a working day worth? | read + edit any day | read only |
| `/quality` | Which attendance records are malformed, and which working days have no record at all? | whole active roster | own rows only |
| `/workplace-lock` | Who has stopped logging time, are they blocked, and what do they read when they are? | full page | "Admins only" empty state |
| Lock screen + write gate (inside `/attendance` and `/time-log`) | Why can't I edit this day, and what do I do? | never locked | sees it when locked |

- **Calendar** is the single source of "required minutes": ledger standing, summaries, missing-day detection, lock
  streaks, sprint capacity, presence matrix, Gantt utilisation and reports all read `CalendarDay` *(from code — 17
  API services query it)*.
- **Data quality** is the hygiene queue; its count rides on the session and becomes the only nav badge in the app
  (Attendance module → "Data Quality") *(from code + observed)*.
- **Attendance lock** turns "you haven't logged time for N working days" into a per-day write block, a notification
  sweep, and a full-page explanation. It ships **disabled**; an admin turns it on *(from code)*.

Navigation in the reference app: Calendar and Data Quality sit in the **Attendance** module (both roles); the attendance lock
sits in the **Admin** module (admin only, no launcher hint) *(from code: `config/nav.config.ts`)*.

---

## Screens

### 1. Calendar — `/calendar`

- **Roles.** Both. Edit affordances only when the session has `ADMIN`; for employees each day cell is a disabled
  button with a default cursor *(from code)*.
- **Layout** *(observed, light theme)*:
  1. Page header: title "Calendar" left; right a month stepper — `‹` icon button, label `YYYY/MM` (min-width ~9rem,
     semibold), `›` icon button. No "today" button, no year jump, no date picker.
  2. **Four KPI tiles** in a row (2 columns on small, 4 on large).
  3. **Month grid**: weekday header row `MON … SUN` (Monday-first, uppercase, muted band), then 7 columns of
     day cells (min height ~84px). Leading blanks before day 1 are muted empty cells; trailing cells after the last
     day are not padded.
  4. **Legend** under the grid: dot + "Working day" (green), "Holiday" (info blue token), "Non-working" (dark grey).
- **KPI tiles** (computed client-side from the visible month):

| Tile | Value | Hint | Visual |
|---|---|---|---|
| WORKING DAYS | count of days with `isWorkingDay` (positive tone) | "of {totalDays} days" | progress bar workingDays / totalDays |
| HOLIDAYS | count of days with a non-null `holidayLabel` | "this month" | progress bar holidays / totalDays |
| REQUIRED / EMPLOYEE | Σ over working days of (`expectedMinutes` ?? 480), formatted `Xh Ym` | "working days × committed" | progress bar required / (totalDays × 480) |
| COVERAGE | semicircle gauge, centre value = working days, centre label "of {totalDays}" | — | gauge |

  COVERAGE repeats WORKING DAYS exactly *(observed: same number twice)*.
- **Day cell** — button with a 2px left accent:

| State (derived) | Rule | Accent | Body text |
|---|---|---|---|
| holiday | `holidayLabel` non-null | info | the label (2-line clamp), info colour |
| working | `isWorkingDay` and not holiday | success green | expected hours `8h` / `7h 30m` (tabular, muted) |
| off | otherwise | none, muted background | "Off" |

  Day number top-left (semibold, tabular). No today marker, no weekend shading beyond "off" *(from code; observed —
  one weekday of each week carried a shorter expected day, set per row)*.
- **Missing rows.** A date with no `CalendarDay` row is drawn from a client default: Sat/Sun → off, other days →
  working at 480 minutes *(from code)*.
- **Edit day dialog** (admin, click a cell; width ~420px):
  - Title = the date as `YYYY/MM/DD`; description "Set the working status and required hours for this day."
  - Fields:

| Field | Control | Default | Enabled when | Notes |
|---|---|---|---|---|
| Working day | switch in a bordered row | the day's `isWorkingDay` | holiday name empty | |
| Expected hours | number, step 0.5, min 0 | `expectedMinutes / 60`, else `8` | working day on and holiday name empty | saved as `round(hours × 60)` |
| Holiday name | text, placeholder an example holiday | stored `holidayName` (raw, not the resolved label) | always | help: "Naming a holiday marks the day non-working." |

  - Footer: Cancel (outline), Save (primary; "Saving…" while pending).
  - Submit payload: `isWorkingDay = name ? false : switch`; `expectedMinutes = (name || !working) ? null :
    round(hours×60)`; `holidayName = trimmed name || null`.
  - Result: toast "Calendar updated" / error toast "Could not update day"; the dialog closes either way; the
    `['calendar']` query family is invalidated (refreshes every screen keyed on it).
  - No client validation beyond `min=0`: empty hours saves 0 minutes; there is no upper bound *(from code)*.
- **States.** Loading: one 384px skeleton in place of the grid (tiles still render, computed from defaults →
  briefly wrong numbers) *(from code)*. No error state: a failed fetch silently renders the default month. No empty
  state (every month has cells).
- **Endpoints:**

| Method | Path | Role | Body / query | Returns |
|---|---|---|---|---|
| GET | `/attendance/calendar?from=YYYY-MM-DD&to=YYYY-MM-DD` | any signed-in | both optional (regex-validated); none = all rows | `[{date, isWorkingDay, expectedMinutes, holidayName, holidayLabel}]` ascending |
| PATCH | `/attendance/calendar` | ADMIN | `{date, isWorkingDay?, expectedMinutes?, holidayName?}` | the normalised row |

### 2. Data quality — `/quality`

- **Roles.** Both; the API scopes rows — admin: every **active** employee; employee: only self (an employee login
  with no employee profile gets 403 "Not permitted") *(from code: `scopeOf`)*.
- **Layout** *(observed)*: page header "Data quality"; right side a **period filter**; body: a two-tab strip with
  a table under each.
- **Period filter** (shared component, also on Summaries, Analytics, Reports, Dashboard):
  - Range hint left of the select: `YYYY/MM/DD – YYYY/MM/DD · N days` (hidden below md).
  - Select (150px) with presets: This month, Last month, Last 30 days, This quarter (quarter start → today), Year to
    date, This year; separator; custom modes Month… (native month input), Year… (select of current year and the two
    before), Range… (date-range picker).
  - Persisted per user under its own key (independent of Summaries'); stored as the preset **name** and rebuilt
    against today on load. Default "This month" *(from code)*.
- **Tabs** (Invalid is the default):

| Tab | Icon | Badge |
|---|---|---|
| Invalid | warning triangle | row count when > 0 |
| Missing | calendar-x | row count when > 0 |

- **Invalid table** — columns: Employee (initials square + name), Date (`YYYY-MM-DD`, tabular), Type (attendance
  type label: Office, Home, Break, Holiday, Leave variants), Times (`h:mm a–h:mm a` from the stored wall clock),
  Reason (warning colour + icon). Reasons (exact rule below): "check-out is at or before check-in" or "single
  {office|home|break|leave} block exceeds 12 hours".
  Empty: "No invalid records" / "Every record in this period is well-formed." *observed*.
- **Missing table** — columns: Employee, Date, Required (right-aligned `Xh Ym`). Empty: "No missing days" / "Every
  active employee logged each working day in this period."
- Rows are **not clickable**: no link to the record, to the employee or to Attendance prefilled; no sort, search,
  employee filter, export or pagination (a month for a full roster renders hundreds of rows in one table)
  *(from code; observed a three-digit Missing badge for one month)*.
- **States.** Loading: a 160px skeleton per tab. Error: none (renders as empty).
- **Nav badge.** The sidebar "Data Quality" row shows `invalidCount + missingCount` from `/auth/me`, a destructive
  pill when > 0 *(from code + observed)*.
- **Endpoints:**

| Method | Path | Role | Query | Returns |
|---|---|---|---|---|
| GET | `/quality` | any signed-in (scoped) | `from`, `to` (both or default current month) | `{invalid: QualityInvalid[], missing: QualityMissing[]}` |
| GET | `/quality/summary` | any signed-in (scoped) | `from`, `to` | `{invalidCount, missingCount}` (unused by this page) |
| GET | `/auth/me` | any | — | `{user, quality: {invalidCount, missingCount}, lock}` |

  `QualityInvalid = {id, employeeId, employeeName, date, type, checkIn, checkOut, workedMinutes, reason}`;
  `QualityMissing = {employeeId, employeeName, date, requiredMinutes}`.

### 3. Attendance lock — `/workplace-lock`

- **Roles.** ADMIN. The page is wrapped in a role gate; others see a centred empty state "Admins only" / "You don't
  have access to this page." All API routes are `@Roles('ADMIN')` *(from code)*.
- **Layout** *(observed, dark theme)*: page header "Attendance lock" with an outline button **Run sweep now** on the
  right; body scrolls, two stacked cards.

#### 3a. Card "Locking" (settings + live preview)

- Description: employees who go this many working days without logging lose the ability to add or edit their own
  attendance and time until an admin fills the gap or unlocks them.
- Two columns on large screens: form left, preview right (≤420px).
- **Form** (react-hook-form + zod; seeded from the server once loaded — the card mounts only after the GET resolves):

| Field | Control | Rules (client = server) | Help text (paraphrased) |
|---|---|---|---|
| Enforce locking | switch in a bordered row, `aria-label` "Enforce locking" | boolean | Off by default; while off nobody is blocked and the list stays empty |
| Threshold | number, 112px wide, min 1 max 30 | required ("Enter a number of days"), integer ("Whole days only"), ≥ 1 ("At least one working day"), ≤ 30 ("thirty is the ceiling") | consecutive working days with neither attendance nor time; weekends, holidays and logged leave don't count |
| Locked-screen message | textarea, 10 rows | trimmed 1–2000 chars ("A message is required" / "Keep it under 2000 characters") | `{days}` is replaced with the threshold |

- Buttons: **Save** (primary; "Saving…"; toast "Lock settings saved"), **Restore default message** (ghost; refills
  the textarea with the built-in default and marks the form dirty; does not save).
- The built-in default message is a light-hearted, multi-paragraph note (headline, a sentence with `{days}`, a jokey
  "penalty" line, a quoted apology, and a closing "who to contact to unlock" line). Its copy names a person and a chat
  tool — TIDEMARK must not reuse it *(from code)*.
- **Preview** — a mock window frame (three dots, caption "What a locked teammate sees") containing the compact lock
  screen, live as the admin types: `{days}` → current threshold; sample missing days = the N calendar days ending
  yesterday, N = min(threshold, 5); the heading streak is pinned to that N *(from code)*.

#### 3b. Card "Locked employees"

- Description switches on enforcement: on → "behind by {threshold} or more working days and currently blocked";
  off → same, plus "Enforcement is OFF, so nobody is actually blocked yet." *observed*.
- Table columns: Employee (name), Behind since (`Ddd YYYY/MM/DD` or "—"), Days missed (right, tabular), Missing days
  (first 3 as chips + a "+N" chip), Actions (right): **Fix times** (ghost link → `/attendance?employeeId={id}`),
  **Unlock** (ghost button).
- Empty: centred muted "Everyone's up to date." *observed* (also always the case while enforcement is off, see rules).
- **Unlock confirm** dialog: title "Unlock {name}?"; body: access returns straight away, the {streak} missing day(s)
  stay missing — it forgives rather than fills; they lock again only if they miss more days from now; buttons
  Cancel / **Unlock**. Success toast "Unlocked".
- **Run sweep now** confirm: title "Run the sweep now?"; body: sends a real notification to everyone currently
  behind or locked who hasn't been told yet, with today's threshold and message — the same sweep that runs hourly;
  buttons Cancel / **Run sweep**. Toast "Sweep ran — nobody new to notify" or "Sweep ran — notified N
  person/people".
- Every mutation invalidates the settings, the locked list **and the admin's own session** *(from code)*.
- **States.** Loading: a 288px skeleton for the settings card, a 192px skeleton for the list. Errors: no explicit
  state; a failed mutation shows the global error toast.
- **Endpoints** (controller `attendance-lock`, all ADMIN):

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/attendance-lock/settings` | — | `{enabled, thresholdDays, lockedMessage, updatedAt}` (defaults when no row) |
| PUT | `/attendance-lock/settings` | `{enabled?, thresholdDays? 1–30, lockedMessage? 1–2000}` merged over current | same shape |
| GET | `/attendance-lock` | `includeAll=true` optional (whole roster, unused by UI) | `{thresholdDays, enabled, employees: LockStatus[]}` (locked only by default) |
| POST | `/attendance-lock/:employeeId/unlock` | `{}` | the employee's fresh `LockStatus` (404 "Employee not found") |
| POST | `/attendance-lock/evaluate` | `{}` | `{announced: employeeId[]}` |

  `LockStatus = {employeeId, employeeName, locked, streak, missingDays[], lockedSince, thresholdDays, message
  ({days} substituted), amnestyThroughDate}`.

### 4. Lock screen and write gate (employee side, inside `/attendance` and `/time-log`)

- **Where.** Both page bodies are wrapped in `WriteLockGate`. Nothing else in the app is gated in the UI *(from code)*.
- **Source of truth.** `/auth/me` carries `lock = {locked, message, streak, missingDays, thresholdDays,
  lockedSince}` for an employee when enforcement is on; `null` for admins, accounts with no employee profile, or
  when enforcement is off. The session query is cached 5 minutes but **re-polls every 60s while locked**, so an
  unlock or a backfill elsewhere frees the UI within a minute *(from code)*.
- **Takeover (first sight).** When locked and not yet acknowledged for this lock episode, the page body is replaced by
  the **lock screen**, a left-aligned 460px column centred on the page:
  1. Eyebrow (attention colour, key icon, uppercase tracking): "Locked since {Ddd YYYY/MM/DD}" (or "Locked").
  2. An illustration of a person yawning at a laptop.
  3. Headline = the message's first paragraph if ≤ 70 characters; otherwise a generated "{N} working day(s)
     isn't/aren't logged" and the whole message becomes body.
  4. Body paragraphs (split on blank lines, rendered as **plain text**, never HTML/markdown); a paragraph wrapped in
     straight or curly quotes is set as an italic pull-quote with a left rule.
  5. "THE DAYS AN ADMIN FILLS" — a bordered list, one row per missing day: date, dashed leader, "—" (an empty hours
     cell, drawn rather than described).
  6. Action strip (attention wash): the message's last paragraph, only if at least two body paragraphs remain.
  7. Text button "Let me see my records (read-only)".
- **Acknowledged (banner).** Dismissing stores the episode key (`lockedSince`) in **sessionStorage**; the page then
  renders with a sticky attention banner on top: "Locked — {N} working day(s) with no attendance or time logged",
  second line = the message's first sentence + " Last day for an admin to fill: {date}." and a ghost button
  **Why am I locked?** that re-opens the takeover. A new streak (different `lockedSince`) or a new browser session
  shows the takeover again *(from code)*.
- **Per-day disabling.** Under the banner the page is fully interactive. Write controls ask `useWriteLocked(day)`
  and disable themselves **only for a gap day** (row actions on an attendance record; day-rail segments, the
  composer, hour cells and discard in the time log), with the tooltip "Locked — an admin fills this day." Navigating,
  filtering and opening records stay enabled *(from code)*.
- **Race path.** If a write is refused with HTTP **423** and body `{statusCode: 423, error: "AttendanceLocked",
  message, lock: {thresholdDays, streak, missingDays, lockedSince}}`, a global mutation-cache handler folds that lock
  into the cached session and refetches it, so the takeover appears from either path. A 423 without the
  `AttendanceLocked` discriminator is ignored (normal error toast) *(from code)*.
- **Notifications.** The bell receives `ATTENDANCE_WARNING` (employee only) and `ATTENDANCE_LOCKED` (employee + every
  admin) rows from the sweep (Module 01 bell; detail in the notifications module).

---

## Business rules & computations

### Calendar

1. **Row shape.** One row per date (`date` is the primary key); no type column. A holiday = `isWorkingDay=false` +
   a holiday name *(from code)*.
2. **Upsert normalisation** (PATCH, in order):
   1. an explicit DTO value wins over the stored one; `null` for `isWorkingDay`/`expectedMinutes` means "not sent";
   2. `holidayName` sent (even `null`) replaces the stored name, trimmed, blank → `null`;
   3. sending `isWorkingDay: true` **without** `holidayName` clears a stale holiday name ("un-holiday");
   4. a non-empty name forces `isWorkingDay=false`;
   5. `expectedMinutes = isWorkingDay ? (dto ?? stored ?? 480) : null`;
   6. `updatedById` = the acting user. A new date is created with `isWorkingDay` default `true`.
3. **Holiday label** (`holidayLabelOf`): null if no row or working; null if name is null **and** the date is Sat/Sun
   (plain weekend); otherwise trimmed name or "Public holiday" (covers blank legacy names and an admin closing a
   weekday without naming it).
4. **Required minutes for an employee over a range** = Σ over working days in range of
   (`expectedMinutes` ?? employee `committedDailyMinutes` ?? 480), restricted to days ≥ `joinedOn` where used
   (ledger, quality). The calendar page's tile uses the 480 fallback only (no per-employee committed value)
   *(from code)*.
5. **Missing rows.** The web grid treats a missing row as weekday-working/480; every API rule only counts rows with
   `isWorkingDay=true`, so a missing weekday row is **not** a working day on the server *(from code; inferred
   inconsistency)*. Rows come from a legacy import and per-day edits; there is no "generate a year" action
   *(inferred — no bulk writer found)*.

### Data quality

6. **Invalid record** (`invalidReason`, mirrored by a SQL predicate for the session count):
   - `checkOut ≤ checkIn` → "Check-out is at or before check-in";
   - else `workedMinutes = max(0, round((checkOut − checkIn) / 60000)) > 720` → "Single {bucket} block exceeds 12
     hours", bucket = office (OFFICE) / home (HOME) / break (BREAK, HOLIDAY) / leave (all leave types).
   - In SQL: `checkOut <= checkIn OR TIMESTAMPDIFF(SECOND, checkIn, checkOut) >= 43230`.
7. **Missing day** — for each **active** employee in scope, each calendar row in `[from, to]` with
   `isWorkingDay`, `date ≥ joinedOn` (no lower bound when unset) and `date < today in the employee's timezone`, with
   **no attendance record of any type** that day → a row with `requiredMinutes = expectedMinutes ?? committed ?? 480`.
   A leave record counts as present.
8. **Period default** = current month (server) when `from`/`to` are absent.
9. **Session counts** (`/auth/me`, every 5 min) are **all-time**, not period-bound: invalid = all invalid records
   (scoped); missing = Σ per employee of max(0, working days before UTC-today and ≥ joinedOn − distinct working days
   with a record). Computed in SQL, UTC "today" *(from code)*.

### Attendance lock

10. **Settings.** Singleton row `id="singleton"`. No row → defaults: `enabled=false`, `thresholdDays` from env
    (default 3), message from env or the built-in default; `updatedAt=null`. Save = upsert merging the sent fields.
11. **Coverage.** A working day is **covered only by a time entry** on that date. Attendance records do **not** count
    and logged leave is **not** exempt *(from code — contradicts the form's help text, see pain points)*.
12. **Verdict** (`decideLock`, derived on every read, never stored):
    - inactive employee → not locked, streak 0;
    - `today` = the employee's local date (timezone, default UTC); window = working days in
      `[today − max(120, 7 × threshold) days, today)`;
    - eligible days = working days `< today`, `≥ joinedOn`, `> amnestyThroughDate`;
    - walk backwards from the latest eligible day, collecting uncovered days, stopping at the first covered one →
      `missingDays` (ascending), `streak = length`, `lockedSince = missingDays[0]`;
    - `locked = enabled ∧ streak > 0 ∧ streak ≥ threshold`.
    - A gap that was later followed by a logged day does not count; backfilling the most recent missing day clears
      the lock instantly.
13. **Write gate** (`AttendanceWriteGate.assertCanWrite(actor, days)`), called inside the services (so REST **and**
    the MCP tools are covered):
    - admins and actors without an employee id pass;
    - enforcement off → pass (one cheap read first);
    - not locked → pass;
    - otherwise refuse with 423 if **any** touched day is in `missingDays`.
    - Touched days: attendance create → the new date; attendance update → old date and new date (if moved);
      attendance delete → its date; time entry create → its date; update / delete → the stored date. Admin bulk
      attendance entry is not gated (admin-only route).
14. **Unlock (amnesty).** `amnestyThroughDate` = the most recent working day before the employee's today; also stamps
    `unlockedByUserId`, `unlockedAt` and clears `notifiedAt`, `notifiedStreakStart`, `warnedStreakStart`. The gap
    stays unfilled; the next missed working day starts a fresh streak.
15. **Sweep.** First run 60s after boot, then every hour (env-configurable). Does nothing while enforcement is off.
    For each active employee:
    - locked → claim `notifiedStreakStart = lockedSince` (compare-and-set: row matches when the column is null or
      different) → if claimed, notify `ATTENDANCE_LOCKED` to the employee **and all admins** with the rendered
      message as reason;
    - 0 < streak < threshold → claim `warnedStreakStart` → notify `ATTENDANCE_WARNING` to the employee only:
      "You have N working day(s) without logged time; after {threshold} days those days lock and only an admin can
      fill them." (paraphrase);
    - streak 0 → clear both claims and `notifiedAt`.
    - Per-employee errors are logged and skipped; the return value lists everyone notified (manual sweep toast).
16. **Message rendering.** `{days}` (all occurrences) → threshold, server-side, before it reaches the session, the
    423 body and notifications.
17. **Dates on screen** use `Ddd YYYY/MM/DD`, parsed as UTC so a bare day never shifts by the viewer's timezone.

---

## Data touched

| Entity | Fields | Written by |
|---|---|---|
| `CalendarDay` | `date` (PK, date), `isWorkingDay`, `expectedMinutes?`, `holidayName?`, `updatedById`, `updatedAt` | Calendar PATCH (admin); legacy import |
| `AttendanceRecord` (read) | `employeeId`, `date`, `type`, `checkIn`, `checkOut`, `originTz` | Module 02 |
| `TimeEntry` (read) | `employeeId`, `date` | Time log module |
| `Employee` (read) | `name`, `active`, `joinedOn`, `timezone`, `committedDailyMinutes` | Module 05 |
| `AttendanceLockSettings` | `id="singleton"`, `enabled` (default false), `thresholdDays` (default 3), `lockedMessage` (text), `updatedByUserId?`, `updatedAt` | PUT settings |
| `AttendanceLockState` | `employeeId` (unique), `notifiedAt?`, `notifiedStreakStart?` (date), `warnedStreakStart?` (date), `amnestyThroughDate?` (date), `unlockedByUserId?`, `unlockedAt?`, `updatedAt` | sweep claims, unlock |
| `Notification` | `employeeId`, `kind` ∈ {`ATTENDANCE_WARNING`, `ATTENDANCE_LOCKED`}, `reason`, `workItemId=null`, `actorUserId=null` | sweep |
| Per-user view pref | key for the quality period (preset name or dates) | Quality page |
| Browser sessionStorage | lock acknowledgement key = `lockedSince` | lock screen |

---

## Pain points in the reference app

**Calendar**
- No bulk tools: a year of weekends, a recurring shorter weekday, or a multi-day holiday is set one cell at a time;
  there is no year view, copy-from-last-year, or import *(from code)*.
- Client fills missing rows as working days while the server treats them as non-working — the page can show a
  working day that no computation counts *(from code)*.
- COVERAGE gauge duplicates WORKING DAYS; "Required / employee" ignores each employee's committed minutes despite its
  hint *(observed + from code)*.
- No today marker, no keyboard navigation of the grid, no error state; Expected hours accepts 0 or blank and has no
  maximum; the dialog closes on failure, losing the input *(from code)*.
- No audit of who changed a day beyond the last `updatedById` (not shown anywhere) *(from code)*.

**Data quality**
- The sidebar badge is an all-time count while the page defaults to this month — *observed* the badge an order of
  magnitude larger than the page's Missing count, so the number never "clears" by working the page.
- Rows lead nowhere: no "fix" link to the record, to Attendance prefilled with employee + date, or to the person.
- No search, employee filter, grouping by person, sort, pagination or export; a full roster month is one long table.
- Badge "today" is UTC while the page uses each employee's timezone — counts can disagree around midnight.
- "Missing" means "no attendance record", while the lock means "no time entry": two different definitions of a gap.

**Attendance lock**
- Coverage rule contradicts the UI copy: help text says attendance **or** time clears a day and leave is exempt; the
  code counts **time entries only** and does not exempt leave *(from code)*.
- "Locked employees" is always empty while enforcement is off (the list filters on `locked`, which requires
  `enabled`), although the card copy implies it shows who *would* be blocked; the "about to lock" view
  (`includeAll`) exists in the API but not in the UI *(observed + from code)*.
- Preview samples plain calendar days (it showed weekend days as "missing") and caps the streak at 5 while the message
  says the full threshold — the heading and body disagree *(observed)*.
- No history of unlocks or notifications; `unlockedBy`/`unlockedAt` are stored but never displayed.
- The default message contains personal/company-specific jokes and a named contact; an admin can only overwrite it.
- Sweep timer is an in-process `setInterval` (every API instance sweeps; correctness relies on the DB claim).

---

## TIDEMARK

### Placement in the new shell

The calm pro workspace: off-white canvas, white cards, ink text, one indigo accent, a slim dark sidebar.

| Screen | Sidebar group | Label | Roles |
|---|---|---|---|
| `/calendar` | People & time | Work calendar | both (edit: admin) |
| `/quality` | People & time | Data quality (count badge, period-scoped — see below) | both (scoped) |
| `/workplace-lock` | Admin | Logging lock | admin |
| Lock screen / banner | inside Attendance and Time log | — | employee |

### What changes

**Calendar**
- Header: `pageHeader` with a **C12 `periodPicker`** in month mode (‹ month ›, Today, jump to month/year).
- KPI row: **C17 `kpiCard`** ×3 — Working days (of N), Holidays, Required hours — plus a **B2 `meter`** "splits" bar
  (working / holiday / off share of the month) instead of a duplicate gauge. Required hours shows the 480 baseline
  and, on hover, "per employee: expected × their committed day".
- Grid: **B3 `calendar` host-mode markers** — each cell shows a marker (working + hours, holiday name, off); a today
  ring; weekends softly tinted; keyboard arrows move between days, Enter opens the day editor; multi-select by
  shift-click / drag to edit a range.
- Day editor: kit `dialog` + kit fields. Validation: hours 0.5–24 in 0.5 steps when working; name ≤ 80 chars; keeps
  input on error. A holiday name and "working" are mutually exclusive (same normalisation as the reference).
- **New bulk actions** (admin, page header menu): "Set weekly pattern…" (per weekday working + hours, applies to a
  date range), "Add holiday…" (name + date range), "Copy holidays from last year". Each previews the days it will
  change before saving.
- Server truth everywhere: TIDEMARK seeds a full calendar for the seeded years so there are **no missing rows**;
  the client never invents defaults.

**Data quality**
- Header: `pageHeader` + **C12 `periodPicker`** with the same presets (This month, Last month, Last 30 days, This
  quarter, Year to date, This year, custom month/year/range), remembered per user (D16; fallback: URL query).
- `tabs` Invalid / Missing with counts; under each a `dataTable` with **B4** grouping by employee (foldable, count per
  group), sort by date, an employee `combobox` filter and search; Missing shows Required hours with a group total.
- **Every row gets a "Fix" row action (C21)**: Invalid → opens the attendance record dialog (Module 02); Missing →
  opens Attendance quick entry prefilled with employee + date. A fixed row disappears on refetch.
- The nav badge counts the **current month** (same definition as the page's default), so working the page empties it.
- One gap definition shared with the lock: a working day is "missing" when it has neither an attendance record nor
  a time entry and is not a full-day leave (see open question).
- Empty states via `emptyState`: "Nothing malformed in this period" / "Every working day is accounted for".

**Logging lock**
- Settings card: kit `card` with a `form` (switch, threshold number 1–30, message textarea 1–2000 with `{days}`
  hint), and a live preview built from **C25 `lockScreen`** in compact mode inside a framed panel. The preview uses
  the real working-day calendar for its sample days and shows the full threshold count. TIDEMARK ships a neutral,
  professional default message (headline, one explanatory sentence with `{days}`, one action line "Ask an admin to
  fill or forgive these days").
- People card: `dataTable` with a segmented filter **Locked / At risk / All** (uses the "about to lock" list:
  streak > 0), columns Employee (`avatar`), Behind since, Days missed (a small **B2 `meter`** streak / threshold),
  Missing days (chips + "+N"), actions **Fill days** (→ Attendance prefilled) and **Forgive** (confirm `dialog`, same
  wording intent as the reference). Works while enforcement is off ("would be locked").
- Activity: a **C15 `timeline`** of forgives and lock/warning notifications (who, when, which streak).
- "Run sweep now" stays in the header behind a confirm dialog; the result toast says how many people were told.

**Lock screen / write gate**
- **C25 `lockScreen`** with the same behaviour: plain-text message with paragraph hierarchy, quoted pull-quote,
  missing days as empty ledger rows, action strip, "See my records (read-only)" → sticky banner with "Why am I
  locked?"; acknowledgement per episode per session.
- Per-day disabling of write controls with the tooltip "Locked — an admin fills this day"; the API answers 423 with
  the lock body and the client folds it into the session.
- Session re-polls every minute while locked.

### Kit elements and gaps

| Need | Kit / elements.md | Generator fallback today |
|---|---|---|
| Month stepper, period presets | **C12 `periodPicker`** | typed `query` dates + prev/next links |
| Calendar with per-day markers, in-place edit | **B3 `calendar`** (host-mode markers) | month grid of `each` cells + a `crud` dialog on `CalendarDay` |
| KPI tiles, split bar | **C17 `kpiCard`**, **B2 `meter`** (splits) | kit `kpi` block, bar `meter` |
| Grouped quality tables, row "Fix" actions | **B4 `dataTable`** (grouped), **C21 `rowActionMenu`** | plain `dataTable` + a link column |
| Lock notice | **C25 `lockScreen`** | `emptyState` banner on Attendance / Time log |
| Unlock / sweep history | **C15 `timeline`** | `dataTable` of `AttendanceLockState` |
| Lock and warning notifications in the bell | **C8 `notificationCenter`** | kit `notifications` block |
| Required minutes, missing days, streaks, at-risk list (computed on read) | **D1 views** | stored `DaySheet` totals kept by `aggregate` steps; streak not computed — the lock list is seeded/maintained by procedures |
| Hourly sweep, warning then lock, once per episode | **D17 scheduled procedures** | a manual "Run sweep" procedure only |
| Per-day write refusal (attendance + time) | **D8** cross-row rule | `pre` guard on `recordAttendance` / `logTime` that `notExists` a lock row for that employee + date |
| Remembered period | **D16 prefs** | URL query |
| Bulk calendar actions (pattern, range holiday) | procedure with a date range (no new element) | one `crud` edit per day |

### Open questions

1. Which coverage rule is intended for the lock — time entry only (code) or attendance **or** time with leave exempt
   (UI copy)? TIDEMARK proposes the latter and the same rule for "Missing".
2. Should a half-day leave plus no time count as covered?
3. Should the Data Quality badge be visible to employees (own count) or admins only?
4. Is a calendar row per date for every seeded year acceptable, or should the server derive defaults
   (weekends off, standard day) for missing rows?
