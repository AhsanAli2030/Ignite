# Module 03 — Ledger, leave, adjustments and payouts

> Part of the TIDEMARK spec. Written from the reference app's source (web `apps/web/src`, API
> `apps/api/src/modules/a2`, schema `a2.schema.prisma`, design notes for "balances & summaries", "dashboard employee
> standing" and "dashboard v2") and a look-only exploration of the running app. Markers: *observed* = seen in the
> exploration, *(from code)* = read in the source, *(inferred)* = deduction. No real names, codes, projects or amounts
> appear here; every example person or figure is invented.

## Purpose & users

This module answers one question per person: **"where does this person stand in hours?"** — what the calendar
required of them, what they attended, how much leave they have earned and drawn, what has been paid out, and the one
signed figure all of that nets to. It also holds the two admin write paths that move that figure without an
attendance record: **payouts** (hours paid out in money) and **adjustments** (a signed change to the requirement).

| User | What they do here |
|---|---|
| **Employee** | Reads their own ledger for a month or a date range; drills into any figure to see the days behind it; reads their own leave balance and summary. Never sees anyone else (server-scoped). |
| **Admin** | Reads the whole team's standing in one table, picks any person, records payouts, adds/removes adjustments, reviews leave balances for the year. |

The reference app grew **three generations** of this feature, all still routable *(from code)*:

| Gen | Route | Nav today | Scope of figures | API |
|---|---|---|---|---|
| A2 (first) | `/summaries`, `/leaves` | **unlisted** (sidebar falls back to "All modules" *observed*) | period balance + lifetime payable; leave per calendar year | `/summaries`, `/leaves` |
| v1 | `/dashboard` | removed from nav (commented out) | window figures mixed with Jan 1 → window-end figures | `/summaries`, `/leaves`, `/analytics/attendance` |
| v2 | `/dashboard-v2` | Attendance module → **"Dashboard"** (first item, launcher hint "hours & balance") | **the selected window only** | `/ledger` |

`/payouts` is listed under the Admin module as **"Paid Hours"**, while the page itself is titled "Payouts" *(from code +
observed)*.

---

## Screens

### S1. Dashboard (ledger) — `/dashboard-v2`

- **Role:** ADMIN and EMPLOYEE (`RoleGate` both). Page header title "Dashboard".
- **Layout** *(observed + from code)*: page header; a filter row (left-aligned, 12 px gap); then either the team table
  (admin with "All employees") or one person's standing. Content padding 24 px × 16 px, sections 20 px apart.

**Filter row**

| Control | Who | Behaviour |
|---|---|---|
| Employee combobox (220 px) | admin only | Options: "All employees" first, then every employee from `/attendance/employees/options` (label = display name; names carry an employee-code suffix like `-0000` *observed*). Searchable ("Search employees…", empty text "Nobody by that name."). Persisted per user (view-pref slice `dashboard-employee`). A stored id no longer in the options falls back to "All employees"; while options are still loading the stored pick stands (no flash). |
| Window filter (`MonthRangeFilter`) | both | **Month mode:** ‹ "Earlier month" · label "Oct 2026"-style (`Mon YYYY`) · › "Later month", stepping whole months across year boundaries; no picker. **Range mode:** a date-range pill ("Custom dates"); the first click is held as a draft and shown on the pill until the second; ends are put in order; "Clear range" returns to this month. Mode menu (ghost "Month ⌄" button): Month · Range *observed*. Switching to Month resets to this month. Any stored period that is not a whole month reads as Range. Hint ("YYYY/MM/DD – YYYY/MM/DD · N days") hidden on this page. Persisted per user (slice `dashboard-team-time-period`, shared with `/dashboard` so both pages compare like with like). |

**S1a. Team standing (admin, "All employees")**

- Heading "Team standing", sub-line "All figures use the selected window. Choose a person for their day-by-day detail."
- Data table, toolbar hidden, pagination only when more than 30 rows (30 per page *observed*), horizontal scroll.

| Column | Value | Format |
|---|---|---|
| Employee | display name; a button (underline on hover) | text |
| Required | `totals.requiredMinutes` | `Xh Ym` |
| Attendance | `totals.attendedMinutes` | `Xh Ym` |
| Leave accrued | `totals.accruedMinutes` | signed `+Xh` |
| Paid hours | `−totals.paidMinutes` | signed, `0m` when none |
| Net remaining | `totals.netMinutes` | signed with proper minus `−` |

  Three optional columns exist in code — **Leaves + Shortages**, **Extra hours**, **Leaves remaining** — but the page
  passes a fixed "hide all three" setting, so they never show *(from code; the design note's "Settings popover" to switch
  them on was not built — none observed)*. Row click or name click → selects that person (sets the combobox).
- States: skeleton block (320 px) while loading or while holding the previous window's rows; on failure an empty state
  "Could not load team ledger" / "Try reloading the dashboard."

**S1b. Person standing (employee always; admin after a pick)**

Top → bottom *(observed + from code)*:

1. **Name line:** avatar (photo or initials), name (15 px semibold), "Probation" badge when on probation, "Hourly" (info)
   or "Salaried" (outline) badge.
2. Caption "Window totals · YYYY/MM/DD – YYYY/MM/DD".
3. **Window band** — one ruled panel, three clickable cells (label / big figure / meter / foot):

| Tile | Figure | Meter | Foot | Tone |
|---|---|---|---|---|
| Required | `requiredMinutes` | — | "N working days" | default |
| Attendance | `attendedMinutes` | attended / required | "office Xh · home Yh" | default |
| Leave accrued | `+accruedMinutes` | — | "N.Nd · 1.5d per touched month" | green when > 0 |

4. **Optional leave band** (green wash) — Leaves + Shortages (red when > 0, foot "Day-by-day leave and gaps"), Extra
   hours (green when > 0, foot "Above required · all hours on days off"), Leaves remaining (signed tone, foot "Accrued −
   shortages"). Hidden by the same fixed setting *(from code)*.
5. **Two-part row** (1/3 + 2/3 on large screens):
   - **Paid hours** tile (blue wash): `−paidMinutes`, red when > 0, foot "N payouts inside this window".
   - **Net card** (red wash when the shown figure < 0, else green wash) with a radio pair **Net remaining | Extra
     hours** *observed*:
     - *Net remaining* (default): button; caption "Attendance + Leave accrued − Required − Paid hours"; big signed
       figure (25 px, red/green). When net > 0 it adds a leave-equivalent line: "**N.N days** of leave · Xh Ym" where
       days = `round1(net / committedDailyMinutes)` ("less than 0.1 day" when it rounds to 0; "1 day" singular).
     - *Extra hours*: not clickable; caption "Attendance − Required"; figure = `attended − required` (plain, signed).
6. **Monthly breakdown** rail — only when the window touches more than one month (see S1d).
7. **Daily hours** chart card — header "Daily hours" or "Weekly hours"; stacked columns office (chart-1) + home
   (chart-2), y ticks in hours. Days plotted = closed days, plus today if it has attendance, that have attended or
   required > 0. Over **62** such days → one column per Monday-start week ("Week of YYYY-MM-DD"). Daily tooltips:
   Required, Extra, Short; non-working days muted.
- Ledger dialog (S1c) opens from every tile and from the net button.
- States: three skeletons (112 / 112 / 320 px) while loading; the previous window's detail is kept while the next
  loads, but only rendered when its `from/to` match the current window. Errors → "Could not load this person's ledger".
  Signed-in user with no linked employee → empty state "No employee record is linked to your account." / "Ask an admin
  to link your login to your employee record."

**S1c. Ledger dialog** (one dialog, eight focuses; max width 680 px; body scrolls at 55 vh; sticky header row; month
separator rows "Month YYYY" whenever the month changes; **pinned footer summed from the rows**, so the footer equals the
tile by construction)

| Focus (title "Focus · Name") | Description (paraphrased) | Columns | Rows | Footer |
|---|---|---|---|---|
| Required | every day and what it asks; weekends/holidays ask nothing; days to come not yet due | Date · Day · Required · Running | every day of the window; future rows muted + "upcoming", today tagged "today"; Day = holiday label / "Weekend" / "Working · 8h" | "Total · N working days" + Σ |
| Attendance | every closed day with hours, office+home, weekends/holidays included; leave is not attendance | Date · In / out · Office · Home · Total | days with attended > 0 and not future; today shows "in progress · Xh" | "Total · N days" + Σ |
| Leaves + Shortages | every working day under its requirement draws its gap from leave; a long day elsewhere does not offset | Date · In / out · Attended of required (with a thin coverage bar) · Short | days with short > 0; In/out cell shows the leave type badge, or times, or a red "Absent" badge | `−Σ` red |
| Leave accrued | each touched, begun month gives 1.5 days, from the joining month, none on probation | Month · In the window ("N days in window" + reason "not begun yet" / "before joining" / "on probation") · Credit | one row per touched month | "Total · N months credited" + Σ green |
| Extra hours | each closed day above requirement; on a weekend/holiday every hour is extra | Date · Why ("over 8h" / "weekend — every hour" / "holiday — every hour") · Required · Attended · Extra | days with extra > 0 | `+Σ` green |
| Leaves remaining | accrued less every shortage, date order, running balance | Date · What · Amount · Balance | events of kinds accrual + short | last balance |
| Paid hours | every payout dated inside the window | Paid on · Note · Amount | payouts | `−Σ` red |
| Net remaining | the formula shown day by day | Date · What · Amount · Balance | events of kinds accrual, extra, short, payout | last balance (= net) |

Event rows *(from code)*: "Leave accrued · Month YYYY · 1.5 days" (dated the 1st of the month, or the window start if
later), "Extra · over 8h", "Shortage · Half-day leave / 6h of 8h / absent", "Paid · Payout · note". Same-day order:
accrual, extra, short, payout. Amount and balance are toned green/red by sign.

**S1d. Monthly breakdown rail** (shared with `/dashboard`) — header "Monthly breakdown" + "N months"; one node per month
(min 126 px, horizontal scroll) on a hairline: month label (current month ringed + "to date"), attended hours (or "no
records"), "of Xh", "N working days", a meter, and the signed balance with ▲/▼. Dot colour: green over, red short,
hollow when nothing recorded. In the ledger version the month balance is `attended − (required − requirement before
first record)` = that month's Extra − Shortages *(from code)*.

**Unmounted in v2** *(from code)*: a "How these numbers are made" section (`WorkedExamples`: real example days of the
window by category — stayed late, left early, leave or absence, weekend worked, public holiday, reduced-hour day, today
in progress, before records began — each with a `DayBar` (required tick, blue attendance, green overflow, red hatching
for a gap), a reconciliation card, and a "Rulebook examples" tab pair Month / Date range fed by `GET
/ledger/scenarios`). It was removed from the page at the product owner's request; the endpoint is still served.

**Endpoints (S1)**

| Method + path | Role | Query / body | Returns / errors |
|---|---|---|---|
| `GET /ledger` | any signed-in | `from`, `to` (`YYYY-MM-DD`, optional; default = current UTC calendar month) | `LedgerRow[]` — admin: every **active** employee; employee: only self. 400 "window must not end before it starts" when `from > to`. 403 for a non-admin with no linked employee. |
| `GET /ledger/:employeeId` | any signed-in | `from`, `to` | `LedgerDetail` = row + `from,to,today,firstRecord,days[],months[],payouts[],totals`. Employee asking for another id → 403; unknown id → 404. |
| `GET /ledger/scenarios` | any signed-in | — | fixed rulebook `LedgerScenario[]` (id, mode month/range, title, blurb, highlights, committed, onProbation, result) computed once per process |
| `GET /attendance/employees/options` | any signed-in | — | `[{label, value, avatarUrl, timezone, role}]` |

---

### S2. Legacy dashboard — `/dashboard`

- **Role:** ADMIN and EMPLOYEE; out of the nav, still routable. Same filter row and same persisted slices as S1.
- **Admin, "All employees"** *(observed + from code)*:
  1. **"Net remaining by employee"** — sub-line "Leave remaining + Extra hours − Paid hours · as of YYYY/MM/DD · click
     anyone for their standing." A dense **diverging bar list** in two CSS columns on wide screens: avatar, name, a bar
     growing right (green) or left (red) from a zero line, signed figure; sorted highest first. Hover extras: Leave
     remaining, Extra hours, Paid hours. Click → picks that person. States: skeleton; "Couldn't load the team's
     standing."; empty "No active employees."
  2. **"Team time"** — "Office vs home hours per person — click anyone for their standing." Panel **"Office vs home
     hours"**: stacked columns per person (rotated labels), reference line at the **median** per-person requirement,
     tooltip Required / Overtime; bar click picks the person. Panel **"Time by employee"**: searchable table — Employee,
     Worked, Required, Overtime (signed tone), Coverage (`worked / required` as a % badge: ≥ 100 % success, ≥ 85 %
     attention, else destructive; "—" when nothing required), Office, Home, Break, Leave. Data: `GET
     /analytics/attendance?from&to&bucket=week` (ADMIN). States: skeleton; "Couldn't load team time analytics."
- **One person** (`EmployeeStanding`) — three requests: period summary detail, the year's leave detail, and the whole
  year's summary detail (for the short-day rows). Sections:
  - Caption **"This window"** + range hint. Band: **Required** = whole-period requirement (`requiredFullMinutes`), foot
    "N working days · Xh due so far" when the window runs past today; **Worked** with meter vs required, foot office ·
    home; **Extra hours** = `standing.extraMinutes` (worked − required *to date*), ▲/▼, foot "vs Xh due so far" or "vs Xh
    required".
  - Caption **"Leave & balance"** + "Jan–Sep YYYY · as of YYYY/MM/DD". Band (green wash): **Leave accrued** (meter
    days/18, foot "N.Nd · 1.5d a month · of 18d / yr" or "on probation — no accrual"); **Leave availed** (`−availed`,
    red; clickable only when > 0 → "Leave availed · Name" dialog listing short days: Date · In / out (or "Absent") ·
    Worked of required + bar · Availed, month separators, pinned totals); **Leave remaining** (accrued − availed).
  - **Paid hours** tile (clickable only when there are payouts → "Paid hours · Name" dialog: Paid on · Note · Amount,
    "Total · N payouts") beside a **Net remaining line**: three terms with "+" operators (Leave remaining, Extra hours,
    Paid hours) and the 26 px headline.
  - Month rail (multi-month windows, worked − required per month).
  - Chart card "Daily hours" / "Weekly hours" (> 62 days → weekly) / "WFH on working days": office/home legend,
    "non-working" swatch, column count, **"WFH workdays"** toggle (lists only working days spent entirely at home, never
    weekly), a rhythm stat "WFH on workdays: N days · Xh home", a dashed **"Committed Xh"** reference line in daily mode;
    weekly/WFH modes clamp the axis to today. Tooltip: Day ("Working day · WFH", holiday label, "Weekend"), Required,
    Overtime, In / out.
  - States: four skeletons; employee without a linked record → the same empty state as S1.

---

### S3. Leaves — `/leaves`

- **Role:** ADMIN and EMPLOYEE (no RoleGate; API scopes). Unlisted in nav.
- **Header:** title "Leaves"; action = **year select** (110 px) offering the current year and the two before it
  *observed* (persisted per user, `a2-leaves-year`; a stored year that has rolled off falls back to this year).
- **Admin:**
  - Metric band (4 cells, each with a meter):

| Cell | Value | Meter | Foot |
|---|---|---|---|
| Accrued · team | Σ accruedDays, `N.Nd` | vs `count × 18` | "of Nd entitlement" |
| Used | Σ usedDays | vs accrued | "full + ½·half" |
| Remaining | Σ remainingDays (green) | vs accrued | "accrued − used" |
| On probation | count | vs headcount | "no accrual yet" (amber when > 0) |

  - Data table (search "Search employees…", **Columns** picker, sortable headers, rows-per-page 10/20/30/40/50, default
    30 *observed*):

| Column | Value |
|---|---|
| Employee | initials tile + name (button → detail sheet) |
| Accrued | `N.Nd` |
| Used | `N.Nd` (muted) |
| Remaining | `N.Nd`, red when < 0 else green (negative balances occur *observed*) |
| Leave value | `max(0, leaveValueMinutes)` as `Xh Ym` |
| Standing | "Probation · N" (N = probation leaves taken) or "Confirmed" |
| (chevron) | "View leave history" |

  - **Detail sheet** (right, 560 px): title name + Probation badge; "Leave standing and history for YYYY."; body = the
    shared leave body (below); skeletons while loading.
- **Employee:** the leave body for themselves only.
- **Leave body:** band Accrued (meter vs 18; foot "of 18d / yr" or "on probation — no accrual"), Used, Remaining (red
  when < 0), Leave value ("remaining × committed"); a note "N probation leave(s) taken — tracked separately, no accrual."
  when any; history table Date · Type · Days (1 for full, 0.5 for half, "—" otherwise), newest first; empty "No leave
  taken this year."
- **Endpoints:** `GET /leaves?year=` (any signed-in; admin all active, employee self) → `LeaveBalance[]`; `GET
  /leaves/:employeeId?year=` → `LeaveBalanceDetail` (+ `history[]`), 403/404 as for the ledger.

### S4. Summaries and adjustments — `/summaries`

- **Role:** ADMIN and EMPLOYEE (API-scoped). Unlisted in nav.
- **Header:** title "Summaries"; action = **period filter**: range hint + a select of presets **This month · Last month
  · Last 30 days · This quarter · Year to date · This year**, a separator, then **Month… · Year… · Range…** *observed*.
  Month… shows a native month input; Year… a select of the current and two previous years; Range… a date-range picker.
  Presets are stored by name and re-resolved against today (a saved "This month" never freezes). Slice
  `a2-summaries-period`.
- **Admin:** metric band — **Overtime owed** (Σ positive balances, ▲ green, foot "across N employees"), **Shortfall**
  (Σ |negative balances|, ▼ red, "under required, this period"), **Payable outstanding** (Σ positive payable, "net of
  payouts"), **On probation** (count, "no leave accrual yet"). Table: Employee (initials, name, time-zone sub-line) ·
  Worked · Required (= required after leaves) · Balance (signed tone) · Payable ("—" when ≤ 0) · Standing (Probation /
  Confirmed) · chevron "View summary". Search, Columns picker, sorting, pagination as S3.
- **Employee summary sheet** (600 px): title name + Probation/Confirmed; "Period balance and manual adjustments.";
  - band Worked (meter vs required-after-leaves; office · home), Required (foot "after Xh leave" or "no leave taken"),
    Balance (signed, ▲/▼, foot "incl. ±Xh adj." or "no adjustments"), Payable (foot "lifetime, net of payouts");
  - day table Date · Type (holiday label in info tone / leave type in attention tone / "Worked" / "—") · Required ·
    Worked · Net (signed tone); empty "No days in this period.";
  - **Adjustments** section: heading + outline "Add" button; list rows date · signed minutes (red/green) · reason ·
    trash "Delete adjustment"; empty "No adjustments in scope." (lists **all** of the person's adjustments, not just the
    period's *(from code)*).
- **Add adjustment dialog** (440 px): title "Add adjustment"; "Manual balance adjustment for Name. Positive raises the
  requirement, negative lowers it."

| Field | Control | Default | Validation (paraphrased) |
|---|---|---|---|
| Date | date picker | today | required |
| Minutes (signed) | number, step 1, placeholder like −120; help "e.g. −120 or 60" | empty | a non-zero whole number |
| Reason | 2-row text area, placeholder like "Approved early leave, requirement lowered" | empty | required |

  Buttons Cancel / "Add adjustment" ("Saving…" while busy). Toasts "Adjustment added" / "Could not add adjustment".
- **Remove adjustment:** confirm dialog "Remove adjustment" — "Remove the ±Xh adjustment — "reason"?" — "Remove".
  Toasts "Adjustment removed" / "Could not remove adjustment".
- **Employee view:** the same summary body for themselves (no adjustments section).
- **Endpoints**

| Method + path | Role | Notes |
|---|---|---|
| `GET /summaries?from&to` | any signed-in, scoped | `EmployeeSummary[]`; loads **lifetime** records for payable |
| `GET /summaries/:employeeId?from&to` | scoped | + `days[]`, `ytdPayouts[]` |
| `GET /adjustments?employeeId=` | ADMIN | newest date first, with `employeeName` |
| `POST /adjustments` | ADMIN | `{employeeId (non-empty), date YYYY-MM-DD, minutes int ≠ 0, reason non-empty}`; stores `createdById` |
| `DELETE /adjustments/:id` | ADMIN | 204; 404 "Adjustment not found" |

### S5. Payouts — `/payouts`

- **Role:** page ADMIN only (`RoleGate`); nav label "Paid Hours", page title "Payouts".
- **Header action:** primary **"Record payout"**.
- **Metric band:** Total paid out (Σ all, "all time"), Payouts (count, "records logged"), Employees paid (distinct,
  "distinct") *observed*.
- **Table:** Employee (initials + name) · Paid on (`YYYY/MM/DD`) · Amount (`Xh Ym`, bold) · Note ("—" when empty);
  newest first; search "Search payouts…", Columns picker, rows per page. **No row actions** — a payout cannot be edited
  or deleted anywhere *(from code + observed)*.
- **Record payout dialog** (460 px): "Log paid-out hours. Payable balance drops by this amount."

| Field | Control | Default | Validation |
|---|---|---|---|
| Employee | select, placeholder "Select employee" (all options) | — | required |
| Paid on | date picker | today | required |
| Minutes | number, min 1, placeholder like 240 | — | a positive whole number |
| Note (optional) | 2-row text area, placeholder like "June overtime settled" | — | trimmed; blank → null |

  Toasts "Payout recorded" / "Could not record payout". On success the lists, summaries and ledgers refetch.
- **Endpoints:** `GET /payouts` (any signed-in; employee sees own only — no page uses this), `POST /payouts` (ADMIN;
  DTO: employeeId non-empty, paidOn `YYYY-MM-DD`, minutes int ≥ 1, note optional).

---

## Business rules & computations

All durations are integer **minutes**; display `Xh Ym` (`formatMinutes`), signed displays use `+` / proper minus `−`
and `0m` for zero; days to one decimal. **"Today" is per employee**, in the employee's IANA time zone. Server default
window = the current calendar month in UTC.

**Shared building blocks** *(from code)*

| Term | Rule |
|---|---|
| committed | `employee.committedDailyMinutes ?? 480` |
| record minutes | `max(0, round((checkOut − checkIn) / 60 000))` |
| bucket | OFFICE → office; HOME → home; BREAK and HOLIDAY → break; LEAVE_FULL/HALF/SHORT and PROBATION_LEAVE_FULL/HALF/SHORT → leave |
| attended / worked | office + home (break and leave never count) |
| day required | a `CalendarDay` row with `isWorkingDay` → `expectedMinutes ?? committed`; non-working or **missing** row → 0 |
| holiday label | non-working row with a name → the trimmed name, or "Public holiday" if the name is blank; a weekend with a null name is not a holiday |
| days before `joinedOn` | ignored everywhere |
| on probation | `confirmedOn` is null or after today |

**R1. Ledger (v2, `/ledger`) — window-only** *(from code)*. For every calendar day `d` in `[from, to]` on/after
joining — past, today **and future**:

```
required(d) = working ? (expectedMinutes ?? committed) : 0
attended(d) = office + home
extra(d)    = max(0, attended − required)          weekend / holiday: every hour is extra
short(d)    = beforeData(d) ? 0 : max(0, required − attended)
beforeData(d) = no record ever, or d < the person's first-ever record date
status(d)   = closed (< today) | today | future    — display only
```

```
Required  = Σ required(d)               Attendance = Σ attended(d)
Shortages = Σ short(d)                  Extra      = Σ extra(d)
Accrued   = Σ over months touched by the window:
              round(1.5 × committed) if reason = accrued, else 0
            reason = before-joining  (month < joining month)
                   | not-begun       (1st of month > today)
                   | probation       (on probation *today*)
                   | accrued
Paid      = Σ payouts with from ≤ paidOn ≤ to
Remaining = Accrued − Shortages
Net       = Remaining + Extra − Paid
          = Attendance + Accrued − (Required − beforeDataRequired) − Paid
accruedDays = (# accrued months) × 1.5;  workingDays = # working days in the window
```

- A long day never offsets a short day (they are separate sums); a future working day counts fully short, so a window
  ending in the future reads negative until the days pass.
- Adjustments are **ignored**; HOURLY staff are **not** zeroed (v2 decisions).
- Worked example (invented): 8 h day, one month, every working day attended exactly, one 4 h payout → Required =
  Attendance, Accrued = 12 h, Net = 12 h − 4 h = **+8 h**, shown as "1 day of leave · 8h".

**R2. Legacy standing (`/summaries` `standing` block, `/dashboard`)** *(from code)* — "as of" `asOf = min(to, today)`,
year = `from`'s year:

```
accruingMonths = months of `year` through `to`'s month (0 if `to` earlier year, 12 if later),
                 less months before the joining month when joined in `year`
accruedDays    = probation ? 0 : min(18, 1.5 × accruingMonths)
leaveAccrued   = round(accruedDays × committed)
leaveAvailed   = Σ over the year's days up to `to`, from the first day with work or leave:
                 max(0, required − worked)          (past days only)
leaveRemaining = leaveAccrued − leaveAvailed
extra          = worked(window) − required(window, days before today only)
paid           = Σ payouts from Jan 1 of asOf's year through asOf
net            = leaveRemaining + extra − paid
```

**R3. Period summary (`/summaries`)** *(from code)*

```
requiredToDate    = Σ day required over working days in [from, to] with date < today
requiredFull      = same over the whole period (today and later included)
leaveDeduction    = Σ over leave records in the period:
                      FULL → day required; HALF → round(day required / 2); SHORT → the record's span
requiredAfterLeaves = max(0, requiredToDate − leaveDeduction)
adjustments       = Σ adjustment minutes dated in the period
Balance (extra)   = worked − (requiredAfterLeaves + adjustments)
Payable           = lifetimeExtra − Σ all payouts ever
                    lifetimeExtra = same Balance formula from 2000-01-01 to today with all adjustments
day.net           = worked − max(0, required − that day's leave deduction)
days listed       = days before today, on/after joining; empty weekends hidden, holidays kept
```

- **YTD block** (Jan 1 of *today's* year, or joining date, → today): extra = Σ per month of `max(0, worked −
  (requiredToDate + adjustments))` — a short month adds nothing; HOURLY → 0; remaining = extra − YTD payouts.

**R4. Leave balance (`/leaves`)** *(from code)* — per calendar year:

```
used      = #LEAVE_FULL + 0.5 × #LEAVE_HALF     (short leave and probation leave not counted)
accrued   = probation ? 0 :
            min(18, days(max(confirmedOn, Jan 1) → min(today, Dec 31)) × 18 / daysInYear)   rounded to 0.1
remaining = round1(accrued − used)               (may go negative)
leaveValue = round(remaining × committed)        (shown floored at 0)
probationLeaveCount = # PROBATION_LEAVE_* records in the year
history   = every leave-bucket record of the year, newest first;
            deductionDays 1 (full), 0.5 (half), 0 (short)
```

**R5. Adjustments** — signed minutes on a date; `+` raises the requirement (lowers balance and payable), `−` lowers it.
They affect **only** R3 (period balance, payable, YTD extra); R1 and R2 ignore them.

**R6. Payouts** — reduce Payable (R3), Paid (R1: inside the window; R2: Jan 1 → as-of). Minutes ≥ 1. Never edited or
deleted.

**R7. Scoping** — `scopeOf(user)`: admin → all **active** employees (or any id in a detail call, active or not);
employee → own id only (another id → 403); a non-admin login with no linked employee → 403 on every list.

## Data touched

| Entity | Fields read / written |
|---|---|
| Employee | id, name, photoPath (avatar), active, timezone, committedDailyMinutes (default 480), joinedOn, confirmedOn, employmentType (SALARIED / HOURLY) |
| User | role (ADMIN / EMPLOYEE), employeeId link |
| AttendanceRecord | employeeId, date, type (10 types above), checkIn, checkOut (read only here) |
| CalendarDay | date, isWorkingDay, expectedMinutes, holidayName (read only) |
| **Payout** | id, employeeId, paidOn (date), minutes (int), note?, createdById, createdAt — index (employeeId) |
| **Adjustment** | id, employeeId, date, minutes (signed int), reason, createdById, createdAt — index (employeeId, date) |

No relations are declared on Payout/Adjustment *(from code)*: `employeeId` is a plain string, names are joined in the
service ("—" for a missing employee).

## Pain points in the reference app

1. **Three accrual rules for one entitlement**: 1.5 d per *touched month* (v2), 1.5 d per month of the year through
   window end from *joining* (legacy standing), and daily pro-rata from *confirmation* (`/leaves`). The same person shows
   three different "accrued" figures on three pages.
2. **Three "used leave" rules**: hours short of requirement (v2/standing), FULL + ½ HALF record counts (`/leaves`), and
   a leave deduction that nets recorded leave out of the requirement (`/summaries`). A recorded leave day is "free" on
   one page and a debit on the others.
3. **Adjustments** exist only on an unlisted page and only move the legacy balance — the live dashboard ignores them.
4. Probation is judged **as of today** for every month (a person confirmed yesterday retro-accrues every past month;
   one on probation today accrues nothing even for an old window).
5. **Payouts are write-once**: no edit, no void, no audit; a typo stays in every balance forever.
6. v2's optional figures (Shortages, Extra, Remaining) are hard-wired off; the design's settings popover was never built,
   and the "Extra hours" radio quietly shows a *different* formula (no accrual, no payouts, no before-data gate).
7. Future days count as short in v2, so the current month reads deeply negative until it ends *observed*.
8. Two dashboards, two unlisted pages, and a nav label ("Paid Hours") that differs from the page title ("Payouts").
9. `/summaries` and the legacy person view load **every record of a person's lifetime** (payable) and fire three
   requests per person view.
10. Column pickers list raw accessor keys ("EmployeeName", "AccruedDays") instead of labels *observed*.
11. Display names carry the employee code as a suffix, which leaks into every list and chart *observed*.
12. The `WorkedExamples` explainer and `/ledger/scenarios` are built and tested but unreachable.

---

## TIDEMARK

**One ledger, one accrual rule, one place.** TIDEMARK keeps the v2 window ledger (R1) as the single definition of a
person's standing. It folds in adjustments and leave history, and it drops `/dashboard`, `/summaries` and `/leaves`.
The look is the calm pro workspace: an off-white canvas, white cards, ink text, one indigo accent for the active
control, and green/red only for signed figures.

| TIDEMARK route | Menu group → item | Replaces | Who |
|---|---|---|---|
| `/balances` | People & time → **Balances** | `/dashboard-v2`, `/dashboard`, `/summaries` | admin: team + any person; employee: self (the menu item reads "My balance") |
| `/balances/:employeeId` | (from a row) | person standing, summary sheet, leave sheet | admin; employee only for self |
| `/payouts` | Admin → **Payouts** (one label everywhere) | `/payouts` | admin |
| — | My work → home card "My balance" (net + leave days) links to `/balances` | — | everyone |

**Rule decisions.**
1. Accrual is **1.5 days × committed per begun month from the joining month**. Probation is judged **per month**: a
   month accrues when `confirmedOn ≤` the month's last day. No other accrual rule exists.
2. **Leave used** = Shortages (hours short of requirement on closed working days, from the first record). The
   year-to-date leave view shows them in days at the person's day length, plus the recorded leave types for context.
3. **Adjustments become a ledger event kind** "Adjustment": a signed change to Required on its date, listed in the
   Required and Net dialogs. "Adjust requirement" is an admin action on the person page.
4. **Future days are shown but not yet due.** Net counts only closed days and today. The full-window Required stays
   on the tile, with the foot "Xh due so far".
5. **Payouts can be voided**, with a reason and kept in history, never hard-deleted. Editing a payout is a void plus
   a new payout.
6. Names are shown without the code suffix. The code is a muted sub-line.

**Screens and the kit elements that draw them**

| Screen / part | Kit (A) | elements.md gap | Notes |
|---|---|---|---|
| Page chrome | `siteHeader` (slim dark sidebar, B9 grouped menus), `pageHeader` | B9 | |
| Window filter | — | **C12 `periodPicker`** (month stepper ‹ › + range, presets, saved per user) | fallback: typed `query` `from`/`to` + prev/next links; D16 for per-user persistence |
| Employee pick | `combobox` (searchable, "All employees" first) | — | admin only |
| Team table | `dataTable` | **B4** (sticky header + first column, **totals row**, column picker with real labels) | columns: Employee, Required, Attendance, Leave accrued, Paid, Net + optional Shortages / Extra / Remaining in the picker |
| Team net at a glance (optional toggle "Chart") | `meter` rows | **C18 `barList` signed** | replaces the legacy diverging list |
| Person header | `avatar`, `status` badges (Probation, Hourly/Salaried) | — | |
| Window tiles + net card | `kpi` block | **C17 `kpiCard`/`statGrid`** (meter, foot, click-through, signed tone) | net card: `tabs` segmented "Net · Extra" |
| Tile → rows dialog | `dialog` + `dataTable` | **B4** (month group rows, pinned totals row, running-balance column) | one dialog component for eight focuses |
| Monthly breakdown | — | **C15 `timeline`** (month-rail variant) | fallback: a small `dataTable` of months |
| Daily / weekly hours | `chart` | **B1** (stacked office/home, dashed required series, muted non-working days) | weekly beyond 62 days |
| Leave this year (person page section) | `card` + `facts` + `dataTable` | B2 `meter` (accrued vs 18 d) | history of leave records |
| Adjust requirement / Record payout / Void payout | `dialog` + `field` (date, signed minutes as **B12** h:m input, reason) | **C21** `toast`, `rowActionMenu` | |
| Payouts list | `crud` block / `dataTable`, `kpi` (total, count, people) | B4, C21 | void shown struck through |
| Empty / loading / error | `emptyState`, skeletons | — | same wording as the reference (paraphrased) |

**Computation gap and fallback.** Every figure here is computed when it is read: per-day requirement from the
calendar, minutes from check-in/out, monthly accrual and the running balance. This is gap **D1** (views), with **D2**
(no datetime difference operator) and **D17** (no scheduled monthly credit). Until views exist, the generator draws
the module from **stored totals**:

- The `recordAttendance` procedure stores `minutes` (D2) and keeps a per-person-per-day `DaySheet` up to date with
  `aggregate` steps: required, attended, office, home, extra, short.
- A per-person-per-month `LedgerMonth` row (required, attended, extra, short, accrued, paid, adjusted, net) is updated
  by the attendance, payout and adjustment procedures. An admin "Credit month" action posts the 1.5-day accrual,
  because no cron exists (D17).
- The person page then reads `LedgerMonth` rows summed over the window's months. A range that starts or ends inside a
  month falls back to `DaySheet` sums. Running balances in the dialogs come from ordered `DaySheet` + event rows.
- The `kpi` blocks are `stat` sums over those rows.

## Open questions

1. Should adjustments survive at all, or be replaced by editing the calendar's expected hours for that person and day?
2. Do HOURLY staff bank extra hours? v2 says yes. The legacy YTD figure says no.
3. Should the yearly entitlement (18 days) and the 480-minute default day be settings rather than constants?
4. Does a leave record (full / half / short) change Required on that day (the legacy deduction), or only explain a
   shortage (v2)? This spec assumes the second.
5. Is a payout always in hours? The reference stores minutes only, with no money amount or rate.
