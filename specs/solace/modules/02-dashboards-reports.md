# Dashboards, analytics and reports

> Part of the SOLACE Clinic spec ([README](../README.md)). Written from a look-only exploration of the reference app (28 Oct 2026); *(from code)* = read from its front-end code, *(inferred)* = an action not executed.

> Scope: the "Healthcare Dashboard" (`/dashboard/stat-dashboard`, four tabs incl. the Super-Admin-only AI Usage
> analytics), the Reports module (`/dashboard/reports`), the visit-note state-transition statistics
> (`/dashboard/stats` and its Settings twin), the Settings › Audit Logs and Settings › AI Model Analysis tabs, and the
> small analytics widgets that other modules reuse (stats/data/notes cards, progress bar, progress ring, trend
> dialog, line-chart wrapper). Facts are *observed* (browser, guarded, look-only) unless marked *(from code)* or
> *(inferred)*. No report was generated, nothing was saved.

## Overview

**What it is for.** Management and clinical-operations insight for one clinic (or "All clinics") over a chosen
period: appointment throughput against a goal, how long patients wait and how long each care step takes against
configured thresholds, habitual no-show patients, new-patient growth, where visit-note signing stalls and which
providers are slow to sign, revenue against goal and how it splits by payer type, a per-appointment time
breakdown, and (Super Admin only) what the AI features cost. A separate **Reports** module produces dated,
downloadable PDF/Excel reports (CDS, Appointment Status, Patient Lead Source, Payment Reconciliation) and keeps a
history of every report generated. **Audit Logs** (a Settings tab) is the forensic trail: every API action as a
"trace" with its database-level "detailed logs", plus a query engine.

**Who uses it.** Super Admin (all of it), Receptionist and Medical Assistant (dashboard Home/Payments/Detailed
time, the state-transition statistics, audit logs); the Healthcare Provider has no dashboard and no Reports
(redirected to Services) but can still open the state-transition statistics and the whole audit trail — see the
role matrix in each section. Nobody but Super Admin can open Reports in this tenant (see "Permissions behind this group").
Related but owned by other groups: the per-patient **Payment History Report** dialog (Patients list menu, key
`PATIENTS_ACTION_BILLING_REPORT`), the RPM AI dashboard, and the Inventory module's own stats overview
("Inventory Management": Categories, Item Definitions, Trackable Items, Transfers, In Stock, In Transit, Assigned,
Unassigned) whose `/dashboard/inventory/user-stats` route is the "User Inventory" list, not analytics.

**How it connects.**
- Reads appointments/services (scheduling module) for goal, no-show and timing metrics; visit-note state
  transitions (visit-note module) for signing bottlenecks, sign time and the per-appointment time analysis;
  payment records and invoices (billing module) for revenue, billed/collected/pending and payer mix; patient
  registrations for "new patients"; the AI call log (every AI feature) for AI Usage.
- The clinic picker in the top bar scopes almost everything (the dashboard also works with **All clinics**; the
  provider KPI drill-down does not). The dashboard is the default landing page for Super Admin only (receptionist
  → Encounters, MA/provider → Services) *(from code: `landingRoute`)*.
- Visit-note **thresholds** (expected min/max minutes per care step) come from the server and drive every
  in-range / out-of-range colour on the Home tab.
- Drill-downs stay inside the module (dialogs); the only cross-module jump is the state-transition table's
  "View Details" → `/dashboard/visit-note/:soapNoteId`.

## Screen inventory

Roles: **SA** Super Admin, **RC** Receptionist, **MA** Medical Assistant (nurse), **HP** Healthcare Provider.
✓ = sees it, ✗ = denied/hidden, (url) = reachable only by typing the URL.

| # | Screen | Route / how to open | SA | RC | MA | HP | Kind |
|---|---|---|---|---|---|---|---|
| 1 | Healthcare Dashboard (shell, header, tabs) | `/dashboard/stat-dashboard` · top nav **Dashboard** (grid icon) · SA landing page | ✓ | ✓ | ✓ | ✗ → `/dashboard/service-instances` | page |
| 1.1 | Dashboard loading overlay | appears on every dashboard fetch | ✓ | ✓ | ✓ | – | overlay |
| 1.2 | Dashboard period selector (Day / Week / Month / Year) | header, right; hidden on tab 4 | ✓ | ✓ | ✓ | – | control |
| 2 | Home tab | default tab | ✓ | ✓ | ✓ | – | tab |
| 2.1 | Appointment goal tracker | Home, first card | ✓ | ✓ | ✓ | – | card + bar chart |
| 2.2 | Patient-journey timing cards (×4) | Home, row 2 | ✓ | ✓ | ✓ | – | KPI cards |
| 2.3 | Journey timing details dialog | "View details" on a timing card | ✓ | ✓ | ✓ | – | dialog |
| 2.4 | Appointments over time & habitual no-show tracking | Home, row 3 | ✓ | ✓ | ✓ | – | panel (line chart + list) |
| 2.5 | New patients card | Home, row 4 left | ✓ | ✓ | ✓ | – | card + line chart |
| 2.6 | Signing bottleneck analysis | Home, row 4 right | ✓ | ✓ | ✓ | – | card (stage list) |
| 2.7 | Visit time by provider | Home, row 5 | ✓ | ✓ | ✓ | – | ranked list |
| 2.8 | Sign time by provider | Home, row 5 (middle column) | ✓ | ✓ | ✓ | – | ranked list |
| 2.9 | Provider KPI details dialog (supervising KPI) | click a provider row in 2.8 | ✓ | ✓ | ✓ | – | dialog |
| 3 | Payments tab | tab "Payments" | ✓ | ✓ | ✓ | – | tab |
| 3.1 | Revenue goal tracker | Payments, first card | ✓ | ✓ | ✓ | – | card + bar chart |
| 3.2 | Payments summary (Billed / Collected / Pending, collection rate) | Payments, card 2 | ✓ | ✓ | ✓ | – | KPI row + meter |
| 3.3 | Payment type distribution | Payments, card 3 | ✓ | ✓ | ✓ | – | pie + 4 tiles |
| 4 | Detailed Appointment Time Analysis tab | tab 3 | ✓ | ✓ | ✓ | – | tab |
| 4.1 | Per-appointment hover card | hover a bar | ✓ | ✓ | ✓ | – | tooltip card |
| 5 | AI Usage tab | tab 4 (rendered only for SA) | ✓ | ✗ | ✗ | – | tab (sub-app) |
| 5.1 | AI Usage › Detail | default sub-tab | ✓ | | | | view |
| 5.2 | AI Usage › Per record | sub-tab | ✓ | | | | view |
| 5.3 | AI Usage › Pricing | sub-tab | ✓ | | | | view |
| 5.4 | AI Usage › Overview / Cost per record / Definitions | present in code, switched off | – | | | | hidden views |
| 6 | Reports (generated-reports list) | `/dashboard/reports` · More › Administration › **Reports** (bar-chart icon) | ✓ | ✗ | ✗ | ✗ | page |
| 6.1 | Generate report dialog | "Generate report" button | ✓ | | | | dialog |
| 6.2 | Report period selector (Day/Week/Month/Year/Custom) | inside 6.1 | ✓ | | | | control |
| 6.3 | Row menu: Download PDF / Download Excel | row ⋮ menu | ✓ | | | | menu |
| 7 | Visit Note State Transitions (statistics) | `/dashboard/stats` (no menu link) | (url) ✓ | (url) ✓ | (url) ✓* | (url) ✓ | page |
| 7.1 | Settings › "Visit Note State Transitions" tab (same table) | profile menu › Settings › tab | ✓ | ✓ | ✓ | ✓ | tab |
| 8 | Settings › Audit Logs | profile menu › Settings › **Audit Logs** | ✓ | ✓ | ✓ | ✓ | tab |
| 8.1 | Trace Logs sub-tab + Detailed Logs panel | default | ✓ | ✓ | ✓ | ✓ | table + panel |
| 8.2 | Query Engine sub-tab | sub-tab | ✓ | ✓ | ✓ | ✓ | form + table |
| 8.3 | Audit log detail dialog | row menu "View Details" | ✓ | ✓ | ✓ | ✓ | dialog |
| 9 | Settings › AI Model Analysis | Settings tab (SA only) | ✓ | ✗ | ✗ | ✗ | tab |
| 10 | Reusable analytics widgets used by other modules (stats card, data card, notes card, AI progress bar, verification ring, RPM trend dialog, line-chart wrapper) | inside PHR / RPM / visit note | – | – | – | – | widgets |

Role columns are observed in the browser with each role's saved session (dashboard, reports, stats, settings
tabs, audit table) except: AI-usage sub-views (SA only by code), MA's stats/KPI data (`✓*` — page opens, the data
call returned 502 during the visit). Healthcare Provider is redirected away from the dashboard and Reports but can
open `/dashboard/stats` and Settings › Audit Logs with full tenant data.

### Permissions behind this group (keys from code; role holdings from the session tokens)
| Key | Meaning (the app's own description) | SA | RC | MA | HP |
|---|---|---|---|---|---|
| `VIEW_DASHBOARD` | "Show the Dashboard (KPIs)" — nav item + route | bypass | ✓ | ✓ | – |
| `SUPER_ADMIN` role | AI Usage tab, AI Model Analysis tab, Settings SA-only tabs | ✓ | – | – | – |
| `VIEW_REPORTS` | "Open Reports: list the reports of each type you hold" | bypass | – | – | – |
| `REPORTS_VIEW_REPORTS` | legacy key present in RC/MA/HP tokens; **unknown to the front end** (has no effect) | – | ✓ | ✓ | ✓ |
| `REPORT_GENERATE_CDS` | "CDS report: generate it and see it in the list" | bypass | – | – | – |
| `REPORT_GENERATE_APPOINTMENT_STATUS` | "Appointment Status report: generate it and see it in the list" | bypass | – | – | – |
| `REPORT_GENERATE_PAYMENT_RECONCILIATION` | "Payment Reconciliation report: generate it and see it in the list" | bypass | – | – | – |
| `REPORT_GENERATE_LEAD_SOURCE` | "Patient Lead Source report: generate it and see it in the list" | bypass | – | – | – |
| `AUDITTRACES_READ_RECORD` | "Tab: Audit Logs" | ✓ | ✓ | ✓ | ✓ |
| `AUDIT_READ_ONLY_ACCESS` | "View only: block every save, send and delete; hide Administration" (strict — SA does not get it implicitly) | – | – | – | – |
| `SETTINGS_TAB_VISIT_NOTE_STATE_TRANSITIONS` | "Tab: Visit Note State Transitions" | bypass | ✓ | ✓ | ✓ |
| `VIEW_SETTINGS` | "Open Settings (profile menu); each tab needs its own row" | ✓ | ✓ | ✓ | ✓ |
| `CLINIC_ACCESS_ALL_CLINICS` | "Work across all clinics" (enables the All clinics choice used by the dashboard) | bypass | – | – | – |

Dependency rules in the role editor *(from code)*: each `REPORT_GENERATE_*` requires `VIEW_REPORTS`; the role
editor groups "Dashboard" = [`VIEW_DASHBOARD`] and "Reports" = [`VIEW_REPORTS` + the four generate keys].
Super Admin "holds every permission implicitly" (`hasPermission` short-circuits), except *strict* checks such as
`AUDIT_READ_ONLY_ACCESS` and the RPM menu item.

<!-- sections follow -->

## 1 Healthcare Dashboard (shell, `app-multi-dashboard`)
- **Route / entry:** `/dashboard/stat-dashboard` (child of `/dashboard`). Top-nav item **Dashboard** (icon `grid_view`,
  first item); Super Admin lands here after sign-in/clinic selection; it is one of only three routes allowed while
  **All clinics** is selected in the clinic picker (`/dashboard`, `/dashboard/stat-dashboard`, `/dashboard/staff`)
  *(from code)*. No query parameters; the active tab and period are **not** kept in the URL (a reload always
  returns to Home / current year).
- **Roles:** route guard needs `VIEW_DASHBOARD` ("Show the Dashboard (KPIs)"). SA ✓ (super admin bypasses every
  check), RC ✓, MA ✓, HP ✗ — HP lacks `VIEW_DASHBOARD`, the guard redirects to the role's landing route
  `/dashboard/service-instances` and the nav item is hidden. Tabs Home/Payments/Detailed time are visible to
  everyone who can open the page (no per-tab permission); the **AI Usage** tab is rendered only when the user
  holds the `SUPER_ADMIN` role (`isSuperAdmin`), not via a permission key. Observed: RC and MA get the same page
  with three tabs (Home · Payments · Detailed Appointment Time Analysis) and the same period selector; HP is
  redirected to `/dashboard/service-instances` and has no Dashboard item in the nav. RC (observed, same clinic,
  same year) gets the data with HTTP 200 but **slightly lower numbers** than SA (Appointment goal 671 vs 688;
  Patient Wait 607/44 vs 612/46 …) — most likely because test patients are excluded for users without
  `VIEW_TEST_USER` ("See test patients and staff") *(inferred)*; the provider KPI drill-down also works for RC.
- **Purpose:** one-page operational and financial KPIs for the selected clinic and period.
- **Layout (desktop 1440):** full-bleed dark navy header band (`--app-header`) with **h1 "Healthcare Dashboard"**
  and subtitle **"Medical practice management system"** on the left and the period selector (white pill group) on
  the right → white tab bar with a segmented control of 3–4 tabs (active tab = filled brand blue `--app-action`,
  white text, rounded-xl, shadow; inactive grey text, hover blue) → scrolling content area (gradient
  `#f5f7fa→#f9fafb` page background, cards white, 1rem radius, 1px `#e5e7eb` border). The whole page is fixed to the
  viewport height (`height: calc(100vh - 3rem)`, own scroll area with the scrollbar hidden).
  Breakpoints: KPI grids go 4→2→1 columns at 1100/640 px, provider lists 3→2→1 at 768/480 px; at ≤1200 px the
  content stops being an inner scroller.
- **Tabs (exact labels, order):** `Home` · `Payments` · `Detailed Appointment Time Analysis` · `AI Usage` (SA only).
  Switching tab triggers a new fetch for that tab (except AI Usage, which loads its own API). The period selector
  is hidden on "Detailed Appointment Time Analysis" (that tab has its own month stepper) and stays visible on AI
  Usage (it sets the AI window).
- **Data / API (from code + observed):**
  `GET /apis/v1/multi-dashboard/data?tab=<home|payments|soap-time>&period=<day|week|month|year>&year=YYYY&month=1-12&week=1-5&day=1-31`
  (+ `doctorId`, `patientId` on `soap-time`; for `soap-time` the period is always `month` and year/month come from
  the tab's own stepper). Observed first call for SA: `tab=home&period=year&year=2026&month=10&week=5&day=29`
  (note: clinic time zone is UTC+14, so "today" is already the 29th while the browser is on the 28th).
  Response `{ home?, payments?, soapTime? }` — only the requested tab's block is filled. The request carries the
  `x-clinic-id` header of the selected clinic (or none for All clinics) and re-runs whenever the clinic changes.
  Every request also carries `X-Timezone` (the selected clinic's time zone, else the browser's), so periods are
  computed in clinic time; the dashboard route is exempt from the interceptor's "no clinic selected → go to clinic
  selection" redirect *(from code)*. Calls are debounced 300 ms and skipped while one is in flight.
- **States:** full-screen loading overlay on every fetch (§1.1); fetch errors are only logged to the console —
  the cards silently keep showing zeros/"N/A" (no error state, no retry). Empty data renders as `0`, `N/A`, `-`,
  `0.00%` and empty lists (no empty-state copy except inside dialogs). Toasts used in this group are Material
  snackbars with a "Close" action: warning top-right 4 s, success top-right 5 s, info top-right 3 s, error
  bottom-centre 5 s *(from code)*.
- **Performance (observed):** the Home payload for a year is very large (every timed visit and every no-show
  patient with a 12-point trend and full appointment history — ~650 rows × 4 cards + ~480 patients for this
  clinic) and took **≈20 s** to arrive on a quiet server; under shared load every change (Day, Week, Month, each
  arrow step, each tab) took **≈60 s**, during which the whole page is blocked by the overlay. Every step of the
  period arrows is a full refetch of all cards (no caching between periods/tabs).
- **UX notes:** title/subtitle are generic ("Medical practice management system"); no "last updated" time, no
  refresh button, no export/print of any card; period and tab not deep-linkable; the blocking overlay hides the
  previous numbers instead of showing them dimmed; the AI Usage tab uses a completely different visual language
  (mono fonts, green/ochre palette) from the other tabs.
- **Kit mapping:** page heading → `pageHeader` (variant `banner`, actions slot = period selector); tab bar → `tabs`
  (`segmented`, URL sync recommended); cards → `card`; overlay → **NEW: `loadingOverlay`** (or per-card skeletons,
  preferred).

### 1.1 Dashboard loading overlay (`app-multi-dashboard-loader`)
- **Shown when:** `isLoadingDashboardData` is true (every tab/period/clinic change on tabs 1–3).
- **Layout:** fixed full-viewport layer with backdrop blur, centred white dialog card (rounded-2xl, shadow-2xl,
  max-w-sm): 64 px indeterminate spinner around a bar-chart icon with a pulsing tinted disc → title → message →
  three animated dots → caption **"This may take a few seconds..."**.
- **Texts by period (exact):**

  | period | title | message |
  |---|---|---|
  | day | Loading Daily Dashboard | Fetching daily overview data... |
  | week | Loading Weekly Dashboard | Fetching weekly overview data... |
  | month | Loading Monthly Dashboard | Fetching monthly overview data... |
  | year | Loading Executive Dashboard | Fetching yearly executive overview data... |
  | other | Loading Dashboard | Fetching dashboard data... |
- **UX notes:** blocks all interaction (period selector buttons are also disabled while loading); no cancel; the
  text says "Executive Dashboard" although the page is titled "Healthcare Dashboard".
- **Kit mapping:** **NEW: `loadingOverlay`** (modal busy state with title/message, `aria-busy`, polite live region)
  — better replaced by skeletons inside each `chart`/`card` while keeping stale values visible.

### 1.2 Dashboard period selector (`app-dashboard-period-selector`)
- **Where:** dashboard header (right); also reused by the patient **"RPM Vitals"** panel (Charts / Table toggle)
  in the patient record *(from code)*. Default period on the dashboard: **year**; component default elsewhere:
  **day**.
- **Control:** one white rounded pill group with four buttons `Day` `Week` `Month` `Year` (labels are the lowercase
  keys capitalised by CSS); the **selected** pill turns brand blue and shows an inline navigator `‹ label ›` instead
  of its name (so with Year selected the group reads `Day Week Month ‹ 2026 ›`):

  | period | label format (observed/code) | step | bounds |
  |---|---|---|---|
  | Day | clinic-formatted date (e.g. `10/29/2026`) | ±1 calendar day | 1 Jan (today−10 y) … 31 Dec (today+5 y) |
  | Week | `2026 October W5` — **week-of-month**, W1 = days 1–7, W2 = 8–14 … W5 = 29–end (not ISO weeks) | ±1 week, rolls over month/year | same |
  | Month | `2026 October` | ±1 month | same |
  | Year | `2026` | ±1 year | current year −10 … +5 |
- **Behaviour:** clicking an unselected pill switches period keeping the same anchor day (stepping weeks moves the
  anchor to the 4th day of the chosen week, stepping months clamps the day to the month length — so after some
  navigation "Day" may open on a different date than today, observed `10/30/2026`); arrows are disabled at
  the bounds and while the dashboard is loading; future periods are allowed (shows zeros). "Today" is the clinic
  time-zone day. Every change emits a selection and a `period/year/month/week/day` parameter string, debounced
  300 ms into one fetch.
- **API params produced:** `period=year&year=Y&month=M&week=W&day=D` (all five always sent).
- **UX notes:** week-of-month labelling ("W5") is unusual — weeks are fixed day ranges of the month (1–7, 8–14 …,
  29–31), so the last "week" has 1–3 days and weeks never align with Monday/Sunday; no
  "Today"/"This week" shortcut, no custom range, no comparison toggle; the label in the selected pill is tiny and
  the arrows are 24 px targets.
- **Kit mapping:** **NEW: `periodPicker`** (granularity segmented control + previous/next navigator + label,
  bounds, keyboard ←/→, optional custom range and "compare to previous period"), closest kit pieces `tabs`
  (`segmented`) + `calendar` (popover for custom).

## 2 Home tab
- **Route / entry:** default tab of §1 (`tab=home`).
- **Roles:** SA, RC, MA (same content; data is clinic-scoped by the server, not role-scoped in the UI).
- **Purpose:** appointment throughput vs goal, patient-journey timing vs thresholds, no-show patterns, new patients,
  signing speed.
- **Layout (top → bottom):** (1) Appointment goal tracker (full width) → (2) four timing cards in a 4-column grid →
  (3) "Appointments Over Time & Habitual No-Show Tracking" panel (chart left, patient list right) → (4) 2-column
  row: New Patients Card | Signing Bottleneck Analysis → (5) 3-column grid: Visit Time by Provider | Sign Time by
  Provider | (empty third column — see §2.8).
- **API:** `GET /multi-dashboard/data?tab=home…` → `home` block (shape below, observed):

  ```
  home.appointmentGoal { fulfilledCount, targetCount, fulfillmentPercent, targetPeriodLabel, trend[{label,count}] }
  home.patientTimingCards.{patientWait|timeWithMa|timeWithProvider|totalVisitDuration} {
      averageMs, sampleCount, threshold{expectedMinMinutes, expectedMaxMinutes, tooShortMinutes|null, tooLongMinutes},
      inRangeCount, outOfRangeCount, (tooShortCount, tooLongCount, outOfRangePercent — read by UI, not sent),
      rows[{patientName, maName?|providerName?, durationMs, breakdown[{label, durationMs}], status: inRange|tooShort|tooLong}],
      preConsultWaitAverageMs, consultWaitAverageMs   (patientWait only) }
  home.appointmentsOverTimeAndHabitualNoShowTracking {
      totals{completed,noShow,cancelled,rescheduled,totalAppointments,completedPercent,noShowPercent,cancelledPercent,rescheduledPercent},
      trend[{label,completed,noShow,cancelled,rescheduled}],
      patients[{patientId, patientName, noShowCount, noShowPercent, totalAppointments, totals{…}, trend[…], history[{date ISO, status, rescheduled bool}]}] }
  home.newPatientsCard { totalUniqueActive, trend[{label,count}] }
  home.signingBottleneckAnalysis { stages[{key, fromState, toState, averageMs, sampleCount, isBottleneck}], totalVisitToSignedMinutes, totalVisitToSignedSampleCount }
  home.visitTimeByProvider[{providerName, notesCount, averageVisitTimeMs}]
  home.signTimeByProvider[{providerUserId, providerName, notesCount, averageSigningTimeMs}]
  ```
  Trend bucket labels (observed): goal/new-patients charts — Year `Jan…Dec`, Month `10/1 … 10/31` (one per day),
  Week the weekday names of that week-of-month (`Thu Fri Sat` for W5), Day the weekday (`Thu`); no-show chart —
  Year `Jan…Dec`, Month **`W1…W5`** (weekly buckets), Week/Day `10/29 …` dates. Every period change took
  ≈60 s to load in this environment.
- **Duration format (all Home cards, from code):** milliseconds → `"{d}d {h}h {m}m"` dropping zero parts, seconds
  only when under a minute (`45s`), so `41m`, `1h 21m`, `2d 15h 8m`; the tooltip (`title`) adds the seconds
  (`41m 40s`) when they were dropped. Zero, null or negative → **`N/A`** (Bottleneck uses **`-`** in red).

### 2.1 Appointment goal tracker (`app-dashboard-goal-tracker`, appointments mode)
- **Data shown:** eyebrow **"APPOINTMENT GOAL"** (uppercase, letter-spaced grey); big value = `fulfilledCount`
  (e.g. `688`); line **"Target: {targetCount} {targetPeriodLabel}"** (`Target: 2,400 this year`; label comes from
  the server: "this year", "this week", …); right side **"{fulfillmentPercent}%"** (rounded, brand blue) over
  **"on pace"**; progress bar (brand blue fill, width = percent clamped 0–100) with captions left
  **"{n} completed + closed"** and right **"{target} target"**; chart title **"FULFILLED BY MONTH"** (year) /
  **"FULFILLED BY DAY"** (day/week/month); ApexCharts **column chart** (series "Fulfilled", one bar per trend
  bucket, brand colour, 6 px radius, 42 % column width, no data labels, dashed light grid, no legend, height 220).
  The chart is hidden when the trend is empty.
- **Metric definition:** fulfilled = appointments in status Completed or Closed in the period *(from the caption;
  computed server-side)*; target = clinic appointment goal for the period *(source of the target not visible in
  UI — no screen to edit it in this group)*; percent = fulfilled ÷ target.
- **Observed targets (this clinic):** 10 "today", 50 "this week", 200 "this month", 2,400 "this year" — i.e. the
  target scales with the period (daily goal × days). Observed values: Year 688 / 2,400 = 29 %; Month (Oct) 46 /
  200 = 23 %; Day 0 / 10.
- **States:** before data: `0`, `Target: 0 this week`, `0%`, empty chart.
- **UX notes:** "on pace" is misleading — it is plain % of target, not pace-adjusted for elapsed time; no
  comparison with the previous period; the target cannot be seen/edited from here.
- **Kit mapping:** `meter` (bar, `target`, `format: number`) + `chart` (`column`) inside a `card` — or
  **NEW: `goalTracker`** (value, target, %, progress, trend columns).

### 2.2 Patient-journey timing cards (`app-patient-timing-cards`, ×4)
- **Cards (fixed order, exact titles) and their dialog column labels:**

  | key | Card title | Actual column | Staff column | Breakdown column | Breakdown items (observed labels) | Threshold (observed) |
  |---|---|---|---|---|---|---|
  | patientWait | Patient Wait Time | Actual Wait Time | – | Wait Breakdown | `Confirmed -> Pre-Consult Start`, `Pre-Consult Complete -> Consult Interview`, `Confirmed -> Consult Interview` | 0–15 min (too long > 15; no "too short") |
  | timeWithMa | Time with MA / Pre-Consult | Actual MA Time | MA | MA Time Breakdown | `Pre-Consult Interview -> Pre-Consult Edit`, `Pre-Consult Edit -> Pre-Consult Complete` | 5–20 min |
  | timeWithProvider | Time with Provider | Actual Provider Time | Provider | Provider Time Breakdown | `Consult Interview -> Consult Edit`, `Consult Edit -> Consult Complete` | 10–20 min |
  | totalVisitDuration | Total Visit Duration | Actual Visit Duration | – | – | – | 40–60 min |
- **Card anatomy:** title + decorative `info` icon (no tooltip, no action) → big average value (duration format;
  `title` tooltip with seconds) → **"Threshold: {min}-{max} min"** + decorative `tune` icon (or `Threshold: N/A`)
  → status pill top-right **"In Range"** (green `#16a05a` on `#e8f9ef`) / **"Out of Range"** (red `#ff1c1c` on
  `#fff0f0`), only when there is at least one sample → two counters **"{n} In Range"** (green) / **"{n} Out of
  Range"** (red) → a 2-segment distribution bar (green / red widths = share of samples, min 4 % when non-zero) →
  footer: for Patient Wait only, two rows **"Pre-consult wait {d}"** and **"Consult wait {d}"**; link-button
  **"View details"** (blue, bottom-right). Card top border 3 px green when in range, red when out of range, grey
  when no samples; value colour follows.
- **Rules (from code):** card status = Out of Range if `average minutes < tooShortMinutes` (when not null) or
  `> tooLongMinutes`; In Range otherwise; no samples → no status. Row status from server: `inRange`, `tooShort`,
  `tooLong`. Counts are of visits (rows), the average is the mean of all rows (so the card can say "Out of Range"
  while most visits are in range — observed: Patient Wait 612 in / 46 out but average 41 m → red).
- **Actions:** "View details" opens §2.3 (fires on pointer-down, Enter or Space).
- **Kit mapping:** **NEW: `kpiCard`** (title, value with unit formatting, threshold line, status pill, split
  counts, distribution bar, footer rows, drill action) — reuses `status` (pill) and `meter` (`segmented` / 2-tone
  bar).

### 2.3 Journey timing details dialog (`app-journey-timing-details-dialog`)
- **Open:** "View details" on a timing card. Material dialog 1180 px (max 96 vw, max-height 88 vh), no autofocus.
- **Layout:** header **h2 = card title** + close button (`close` icon, aria-label "Close") → tab strip
  **"In Range ({n})"** | **"Out of Range ({n})"** (underlined active tab) with a right-aligned summary
  **"{pct}% in range"** / **"{pct}% out of range"** (pct = active count ÷ samples, 0 decimals; green for in, red for
  out) → scrolling table.
- **Default tab:** Out of Range when it has rows, else In Range.
- **Columns:** `Patient` (full name) · `{Actual … }` (duration format) · staff column (`MA` or `Provider`, value
  "Unknown" when missing; only on the MA and Provider cards) · breakdown column (`Wait Breakdown` / `MA Time
  Breakdown` / `Provider Time Breakdown`; cell = `label: duration | label: duration`) · `Status` (pill "In Range"
  green / "Out of Range" red — tooShort and tooLong both show "Out of Range").
- **Observed (Time with Provider, year):** tabs "In Range (81)" | **"Out of Range (586)"** (active), summary
  **"88% out of range"** (red), rows ordered longest first (e.g. `17d 50m`, `14d 20h 7m` …), breakdown cell
  "Consult Interview -> Consult Edit: 17d 49m | Consult Edit -> Consult Complete: 1m", red "Out of Range" pills.
  Multi-day "visit" durations show that open/abandoned notes are not excluded from the averages.
- **Empty state:** single row **"No patients in this range."**
- **Missing:** no search, sort, pagination (hundreds of rows in one scroll), no export, no link to the visit /
  patient, no indication whether out-of-range means too short or too long.
- **Kit mapping:** `dialog` (`modal`/`sheet`) + `tabs` (with counts) + `dataTable` (with `status` column) →
  generic **NEW: `drilldownDialog`** (title, segmented filter with counts, summary %, table).

### 2.4 Appointments Over Time & Habitual No-Show Tracking (`app-appointments-over-time-no-show`)
- **Layout:** one white panel, two columns (chart 1fr | side 1.05fr; stacks at ≤1180 px).
  - **Left:** title **"Appointments Over Time & Habitual No-Show Tracking"**, subtitle **"Trend lines with no-show
    patient filter"**, context line **"Showing {All patients | <patient name>}"**, ApexCharts **line chart**
    (height 300, smooth curves) with 4 series and fixed colours: **Completed** `#16a34a` (solid), **No-Show**
    `#f59e0b` (dashed), **Cancelled** `#dc2626` (solid), **Rescheduled** `#8b5cf6` (dashed); legend top-left;
    shared tooltip; x labels rotated −45°; y min 0. Points where the bucket's No-Show count ≥ threshold get a big
    red marker (8 px, white stroke) on the No-Show line.
  - **Right:** filter row = search box (placeholder **"Search patient"**, filters the list by name, client-side) ·
    **"No-Show Threshold"** native select (options **1, 2, 3, 4, 5, 10**, default **3**) · button
    **"Clear patient filter"** (`restart_alt` icon, only when a patient is selected) → 5 summary tiles:
    **Completed** (green tint), **No-Show** (amber), **Cancelled** (red), **Rescheduled** (violet), each with the
    count and **"{n}/{total} = {pct}%"** (2 decimals), and **Total Appointments** (grey) → heading **"Patients
    exceeding no-show threshold"** with a red pill **">= {threshold}"** and caption **"{k} patients with at least
    {threshold} no-show appointments"** → list header `Patient Name | No-Show | No-Show %` → scrolling list (max
    17 rem) of every patient with appointments in the period: name (with `warning_amber` icon and red row tint
    when `noShowCount ≥ threshold`), **"{noShow} / {total}"**, **"{pct}%"** (1 decimal) → footer **"Showing all
    {n} patients"** / **"Showing selected patient"**.
- **Interactions (all client-side, observed):** clicking a patient row selects it: the chart switches to that
  patient's trend, tiles show the patient's totals, the list collapses to that row and expands an inline
  **"All appointments"** history, newest first (each row: date as `MMM D, YYYY`, e.g. "May 15, 2026", and status — observed statuses `Scheduled`,
  `No-Show`, `Completed`, `Cancelled`, `Closed`, `Rescheduled`, plus a suffix **"/ Rescheduled"** when the
  appointment had been rescheduled). Changing the threshold re-flags rows and markers.
- **Toast (from code):** whenever the set of flagged patients changes, a warning toast **"{n} habitual no-show
  patient(s) need follow-up."** (singular/plural) — fires on every load where anyone is flagged.
- **Metric definitions:** percentages are of all appointments in the period (`n / totalAppointments`); a patient
  is "habitual" when `noShowCount ≥ threshold` within the selected period.
- **States:** no data → all tiles `0`, `0/0 = 0.00%`, "Showing all 0 patients", empty chart axes.
- **Observed (year 2026):** Completed 688 (688/3064 = 22.45%), No-Show 485 (15.83%), Cancelled 345 (11.26%),
  Rescheduled 76 (2.48%), Total 3064; "46 patients with at least 3 no-show appointments"; "Showing all 483
  patients"; list ordered by no-show count, highest first (server order).
- **UX notes:** the list mixes all patients with flagged ones (no "flagged only" filter, no sort control);
  threshold isn't persisted; the warning toast on every page load is noisy; patient names are
  not links (no way to act — call, message, open chart — from the list); 5 tiles use 3+2 grid with an orphan.
- **Kit mapping:** `chart` (`line`, multi-series → needs extension, see Reusable elements) + **NEW:
  `statTile`** (count + ratio caption + tone) + `searchBar`/`combobox` (simple input) + `filters` (threshold as a
  select/stepper) + `dataTable` (`cards` on phone) with row expansion → **NEW: `expandableRow`** /
  `accordion` for the history.

### 2.5 New Patients Card (`app-new-patients-card`)
- **Data shown:** title **"New Patients Card"**, subtitle **"Unique active patients"**, row **"Total unique active
  patients"** + bold number (`totalUniqueActive`), ApexCharts **line chart** (height 220, smooth, markers 4 px,
  legend top) with one series **"New Patients"** plotted **cumulatively** (running sum of `trend[].count`); when the
  trend has a single point a blank first point is prepended so a line can be drawn. Chart hidden when the trend
  is empty.
- **Metric definition:** number of distinct active patients first registered in the period *(inferred from
  label; server-side)*. Observed for the year: 398, monthly buckets 25, 65, 30 … plotted as a running total that
  stays flat for future months (Nov, Dec).
- **UX notes:** the card title literally contains the word "Card"; cumulative line is not labelled as cumulative;
  no comparison with the previous period.
- **States:** no data → "0" and no chart. Route/roles as §2.
- **Kit mapping:** `chart` (`area`/`line`, cumulative option) with header total → `chart` pro tier (title, total,
  compare).

### 2.6 Signing Bottleneck Analysis (`app-signing-bottleneck-analysis`)
- **Data shown:** title **"Signing Bottleneck Analysis"**, subtitle **"Avg time by workflow stage"**; one row per
  stage: label **"{From} -> {To}"** (state keys humanised: `SOAPNOTE_` stripped, words capitalised, `SIGNED` →
  "Signed"; the first two stages start at **"Check-in"**), average duration (red when the server flags
  `isBottleneck`; red **"-"** when zero/none) and **"({sampleCount})"** in grey; footer **"Total visit → signed
  (avg): {duration} ({n})"**.
- **Stages observed (13, server order, exact labels):** `Check-In -> Preconsult Interview` (37m, n=1332) ·
  `Check-In -> Consult Interview` · `Preconsult Interview -> Preconsult Edit` · `Preconsult Edit -> Preconsult
  Complete` · `Preconsult Complete -> Consult Interview` · `Consult Interview -> Consult Edit Soa` · `Consult
  Interview -> Consult Edit Soap` · `Consult Edit Soa -> Consult Edit Soap` · `Consult Edit Soap -> Consult Plan
  Finalized` · `Consult Plan Finalized -> Consult Complete` · `Consult Edit Soap -> Consult Complete` · `Consult
  Complete -> Signed` (13h 21m) · `Signed -> Closed` (1d 19h 38m); footer observed **"Total visit → signed (avg):
  19h 44m (349)"** for the year. On an empty day every row shows a red `-` and `(0)`.
- **Rules:** durations are averages over notes that made that transition; the "embedded" input hides the header
  (component is reusable without its card chrome) *(from code)*. All 13 stages were flagged as bottlenecks in the
  observed data, so every value was red — the flag has no visible threshold or legend.
- **UX notes:** raw state names ("Consult Edit Soap") leak into the UI; no visual bar to compare stages; no
  explanation of what makes a stage a bottleneck.
- **States:** no data → every row red `-` `(0)`, footer `- (0)` (). Route/roles as §2.
- **Kit mapping:** **NEW: `stageDurationList`** (ordered stages, value, sample size, alert tone, optional bars) —
  could be a `facts` list with `meter` bars.

### 2.7 Visit Time by Provider (`app-visit-time-by-provider`)
- **Data shown:** title **"Visit Time by Provider"**, subtitle **"Average visit time"**; scrolling list (max 20 rem)
  of rows: provider name (bold), **"{n} notes with timing"**, average visit time (blue, duration format with
  seconds tooltip; `N/A` when none). All providers of the clinic are listed, including those with no notes
  (shown as `N/A`); order as sent by the server (observed: longest average first).
- **Actions:** none (rows not clickable).
- **Observed:** 83 rows (every provider of the tenant, 60 with data); top values `2d 10h 44m`, `2d 4m`, `1d 17h
  45m` (open notes inflate "visit time"); providers with no notes show "0 notes with timing · N/A".
- **Kit mapping:** **NEW: `rankedList`** (label, meta, value, optional bar and click) — or `dataTable` compact.

### 2.8 Sign Time by Provider (`app-sign-time-by-provider`)
- **Data shown:** title **"Sign Time by Provider"**, subtitle **"Click provider for detailed supervising KPI"**,
  header metric **"Avg overall sign time"** + value (= Σ(avg × notes) ÷ Σ notes over all providers, weighted;
  `N/A` when no notes); rows: provider name, **"{n} notes with signing timing"**, average signing time (blue).
  The card is meant to span 2 of the 3 grid columns, but the span is set on the inner element, so in practice
  both provider cards are one column wide and the third column stays **empty** (layout bug, observed).
- **Actions:** clicking a row opens §2.9 for that provider. If **All clinics** is selected, a warning toast
  **"Select a clinic to view provider KPI data."** is shown instead *(from code)*.
- **Observed:** header "Avg overall sign time **16h 35m**" (year); rows ordered slowest first (`2d 15h 8m`,
  `2d 5h 59m`, `1d 20h 50m` …); meta "1 notes with signing timing" (no singular form).
- **Kit mapping:** **NEW: `rankedList`** with `onSelect` drill-down.

### 2.9 Provider KPI Details dialog (`app-supervising-kpi` in a dialog)
- **Open:** row click in §2.8 (dialog 1120 px, max 96 vw / 86 vh, no autofocus, rounded 16 px). No close button —
  closes by Esc or backdrop only.
- **Layout:** header strip **"Provider KPI Details"** (left) + provider name (right) → three large gradient cards:
  1. **AVERAGE SIGNING TIME** (blue gradient) — duration (e.g. `2d 15h 8m`, tooltip with seconds) and
     **"{withData} of {total} Visit Notes Signed"**;
  2. **PENDING SIGNATURES** (orange) — count + **"Consult interview ended — awaiting signature"**;
  3. **DRAFTS IN PROGRESS** (green) — count + **"Consult interview not completed — work in progress"**.
- **States:** **"Loading KPI data..."** with a 50 px spinner; **error (observed for MA when the API answered 502):**
  the dialog shows only its header strip — no cards, no message, no retry; standalone mode (not used anywhere in the app today)
  shows **"Supervising Provider KPI"** heading with a provider autocomplete (`/employee`, roles
  HEALTHCARE_PROVIDER and SUPERVISING_PROVIDER, placeholder "Select Supervising Provider") and the empty text
  **"Please select a Supervising Provider to view KPI data."** *(from code)*.
- **API:** `GET /soap-note/supervising-kpi/{providerUserId}` → `{ averageSigningTimeFormatted{days,hours,minutes,seconds},
  totalSoapNotes, soapNotesWithData, pendingSoapNotes{unsignedCount}, inProgressSoapNotes{inProgressCount} }`.
  Note: this KPI is **not period-scoped** (no period params) although it opens from a period-scoped card.
- **UX notes:** numbers can contradict the card it came from (different scope/time window); the orange/green
  colours suggest good/bad but are arbitrary; the counts are not links to the pending notes.
- **Kit mapping:** `dialog` + 3× **NEW: `kpiCard`** (hero variant) — or `facts` (`tiles`).

## 3 Payments tab
- **Route / entry:** tab "Payments" (`tab=payments`). Same roles as §2 (no billing permission is checked in the UI —
  RC and MA see clinic revenue).
- **Layout:** 3 stacked panels: Revenue goal tracker → Payments summary → Payment type distribution.
- **API:** `GET /multi-dashboard/data?tab=payments&period=…` → `payments { revenueGoal{collectedAmount, targetAmount,
  revenuePercent, targetPeriodLabel, collectionsTrend[{label, amount}]}, billingSummary{billedAmount,
  collectedAmount, pendingAmount, collectionRate, averageBilledAmount, averageCollectedAmount, appointmentCount},
  paymentTypeDistribution{selfPayAmount, copayAmount, insuranceAmount, deductibleAmount} }` *(keys from code; see
  observed values/shape in Entities)*.

### 3.1 Revenue goal tracker (`app-dashboard-goal-tracker`, currency mode)
- Same component as §2.1 with: eyebrow **"REVENUE GOAL"**, value **"$12,345"** (no decimals), **"Target: ${target}
  {periodLabel}"** (observed "Target: $24,000 this month"), percent in red `#ef4444` + "on pace", red progress fill `#ef5c5c`, captions **"${n} collected"**
  / **"${n} target"**, chart title **"COLLECTIONS BY MONTH"** / **"COLLECTIONS BY DAY"**, column chart series
  **"Collected"** in `#ef5c5c`, y-axis abbreviated (`12k`).
- **Observed:** Year "$1,234,829,202 · Target: $288,000 this year · **428,760%** on pace" (percent text is not
  clamped, only the bar is; the amount is test data); Month "$131 · Target: $24,000 this month · 1%"; Day "$0 ·
  Target: $1,200 today · 0%". Y-axis labels abbreviate only with "k" (observed `1500000k`).
- **UX notes:** revenue is always red regardless of performance (colour carries no meaning); "$" hard-coded; no
  M/B abbreviation; no guard against absurd values.
- **Kit mapping:** **NEW: `goalTracker`** (= `kpiCard` + `meter` with target + `chart` columns, `format: money`).

### 3.2 Payments summary (`app-payments-summary`)
- **Data shown:** three columns — **BILLED** `$x.xx` "Total charges generated" "Avg billed: $x.xx"; **COLLECTED**
  (green) `$x.xx` "Payment records" "Avg collected: $x.xx"; **PENDING** (amber) `$x.xx` "Awaiting payment"
  "Avg pending: $x.xx" (= pending ÷ appointmentCount, computed in the UI) → divider → **"COLLECTED VS BILLED"**
  label with the rate **"{collectionRate}%"** (2 decimals) and a bar (green fill on an amber track, width =
  rate clamped 0–100) and caption **"Collected $x / Billed $y"**.
- **Observed (Oct 2026):** BILLED $78,783.00 (Avg billed $625.26) · COLLECTED $131.00 (Avg collected $1.04) ·
  PENDING $78,652.00 (Avg pending $624.22) · COLLECTED VS BILLED 0.17% "Collected $131.00 / Billed $78,783.00".
  The year view showed 18-digit test amounts (e.g. billed ≈ $8.7e16) rendered verbatim.
- **Metric definitions (inferred from labels/values):** billed = total charges of the period's services;
  collected = sum of payment records; pending = billed − collected; averages = amount ÷ appointment count;
  collection rate = collected ÷ billed.
- **Kit mapping:** **NEW: `statTile`** ×3 (money format, tone) + `meter` (`bar`, `format: percent`, tones
  success/warning).

### 3.3 Payment type distribution (`app-payment-type-distribution`)
- **Data shown:** eyebrow **"PAYMENT TYPE DISTRIBUTION"**; ApexCharts **pie** (gradient fill, height 320, legend
  bottom, data labels show the **$ amount** of each slice with drop shadow, tooltip `$x,xxx.xx`) with fixed
  order/colours **Self Pay** `#4caf50`, **Copay** `#2196f3`, **Insurance** `#9c27b0`, **Deductible** `#ff9800`
  (zero slices are drawn as 0.000001 so the legend keeps all four); right side 2×2 tiles (Self Pay green tint,
  Copay blue, Insurance violet, Deductible orange) with amount `$x.xx` and share **"{p}%"** with **3 decimals**
  (`12.345%`).
- **Empty state:** the pie area shows **"No collected payment amounts for this period"** (legend stays) when the
  total is 0; tiles show `$0.00` / `0.000%`. Observed month (Oct 2026): Self Pay $10.00 (7.634%), Copay $121.00
  (92.366%), Insurance and Deductible $0.00; year totals were dominated by one implausible test amount (≈$1.2 bn),
  which the UI shows without any sanity check.
- **UX notes:** the pie colours (`#4caf50`…) differ from the tile colours (`#16a34a`…) for the same category;
  3-decimal percentages are noise; a pie with dollar data labels is hard to read — a stacked bar or donut with
  the total in the centre would be clearer.
- **Kit mapping:** **NEW: `donutChart`** (categorical share with centre total, legend with value + %), or `chart`
  extended with a `donut` variant; tiles → **NEW: `statTile`**.

## 4 Detailed Appointment Time Analysis tab (`app-soap-note-time-breakdown`)
- **Route / entry:** tab 3 (`tab=soap-time`). The header period selector is hidden; the tab has its own month
  stepper and filters. Roles: SA, RC, MA.
- **Purpose:** one bar per visit note in a month showing how long it took — either the recorded interview time
  or the full workflow-stage history — to spot slow visits and providers.
- **Layout:** one card: header row = **h3 "Detailed appointment time"** · segmented **Time basis** group
  (`role=group`, aria-label "Time basis"): **"Interview times"** | **"Transition history"** · **Month** group
  (aria-label "Month"): `‹` (aria "Previous month") **"October 2026"** `›` (aria "Next month"; disabled for future
  months and while loading) · two filters (provider autocomplete placeholder **"All providers"** over `/doctors`;
  patient autocomplete placeholder **"All patients"** over `/patients`, secondary line = phone; both hide their
  labels and are disabled while loading) → hint line (basis description, see below) → totals row → chart → foot
  note.
- **Basis hints (exact):** Interview times — *"The recorded interview duration — time the interview was actually
  running, excluding editing and review."*; Transition history — *"Same workflow stages and durations as Signing
  Bottleneck Analysis on Home — one stacked bar per visit."*
- **Totals row:** **Total** {h m} · (interview basis only) **Pre-consult** {…} · **Consult** {…} · **Average per
  note** {…} *"over {n} note(s)"*. Format here is `1h 5m`, `12m 30s`, `45s`, `0m` (different from Home's format).
- **Chart:** stacked **column chart**, one 16 px bar per note, oldest first, y-axis **"Time (minutes)"**, x labels
  = note label rotated −45° (max 16 ticks), no Apex tooltip (custom hover card instead). Interview basis: 2
  segments **Pre-consult** `#7c9cc4` / **Consult** `#245c97`. Transition basis: one segment per stage that has
  any value, 11-colour palette (`#94a3b8 #cbd5e1 #7c9cc4 #5b8ab5 #3d7aa6 #245c97 #1e4a7a #7dd3c0 #2a9d8f #e9c46a
  #f4a261`), with a clickable legend that toggles stages; **"Consult Complete → Signed"** and **"Signed → Closed"**
  start hidden (off) because they dwarf the visit itself. Above 80 notes the chart switches to a virtualised
  HTML bar renderer (horizontal scroll window of ±64 bars, own y-axis "0 / mid / max" and "min" unit) for speed.
  Animations only when ≤ 40 bars.
- **Hover card (§4.1, `role=tooltip`):** patient name · **"Visit date · {Month d, yyyy}"** (browser locale, e.g. "October 1, 2026") · Provider · Service ·
  Service # (zero-padded to 4) · Encounter (zero-padded) · Status (visit-note state label: Started, Pre-consult
  interview, Pre-consult edit, Pre-consult complete, Consult interview, Editing S/O/A, Multi-LLM assessment,
  Editing SOAP, Plan finalized, Complete, Cancelled, Closed) · then either **Interview times** block (Pre-consult,
  Consult, Total) or **Transition history** block (one row per counted stage + Total) · flags **"No interview
  duration was recorded for this note."** or **"Still in progress — the current phase is not counted yet."**
  The card follows the pointer and flips to stay on screen.
- **Foot notes (exact patterns):** *"{n} note(s) in {Month YYYY}, oldest first — one bar each. Hover a bar for that
  appointment; scroll sideways for the rest of the month."*; *"{n} note(s) recorded no interview duration —
  missing timing, not a zero-minute visit."*; transition basis: *"… one bar each, stacked by the same stages as
  Signing Bottleneck Analysis. …"*
- **States:** **"Loading {Month YYYY}…"**; empty **"No SOAP notes with recorded time in {Month YYYY}."** (note the
  internal term "SOAP notes" leaking into the UI).
- **API (observed):** `GET /multi-dashboard/data?tab=soap-time&period=month&year=2026&month=10&week=5&day=30
  [&doctorId=…][&patientId=…]` → `soapTime { year, month, breakdown { notes[108 × {soapNoteId, label ("1 Oct"),
  occurredAt "YYYY-MM-DD", visitDateInt YYYYMMDD, patientName, providerName, serviceName, serviceNumber,
  encounterNumber, soapNoteState, interview{preConsultMs, consultMs, totalMs, recorded}, transition{preConsultMs,
  consultMs, totalMs, openState}}], transitionNotes[117 × same + stageDurations[13 × {key, fromState, toState, ms,
  counted}]], transitionStageOrder[13 × {key, fromState, toState}], totals{interview{…, noteCount, averageMs},
  transition{…}}, notesWithoutInterviewTiming (7), notesWithOpenState (12), notesInRange (116) } }`. Note states
  seen in October: Pre-consult interview/edit/complete, Consult interview, Multi-LLM assessment, Edit SOAP, Plan
  finalized, Consult complete, Closed. Provider picker: `GET /doctors?page=1&per_page=30` (30 options on first
  page); patient picker: `GET /patients?…` (search-as-you-type).
- **Observed (October 2026, all providers/patients):** Interview basis — **TOTAL 44h 25m · PRE-CONSULT 9h 44m ·
  CONSULT 34h 40m · AVERAGE PER NOTE 31m 44s** *over 84 notes*; foot notes "108 notes in October 2026, oldest first
  — one bar each…" and "7 notes recorded no interview duration — missing timing, not a zero-minute visit.".
  Transition basis — **TOTAL 1600h 31m · AVERAGE PER NOTE 13h 40m** *over 117 notes*; legend chips use "→"
  (`Check-In → Preconsult Interview` …) with the two hidden stages struck through. Totals labels are rendered in
  small caps (TOTAL, PRE-CONSULT, CONSULT, AVERAGE PER NOTE). With >80 notes the virtual renderer is used: no
  x-axis labels at all, and its own y-axis labels are **misaligned** (observed "895 / 447 / 0" with "0" drawn
  well above the baseline and a stray "MIN" at the bottom) — a visible bug. One outlier bar (hundreds of minutes)
  flattens every other bar; there is no log scale, cap or outlier marker.
- **Hover card observed fields:** heading = patient name, "Visit date · September 24, 2026" (the visit date can
  fall outside the month being viewed because notes are placed by transition time), Provider, Service, Service #,
  Encounter, Status ("Closed", "Consult interview" …), then "INTERVIEW TIMES" (Pre-consult / Consult / Total) or
  "TRANSITION HISTORY" (stage rows + Total).
- **Rules:** transition totals are computed client-side from visible (non-hidden) counted stages; month stepper
  cannot go past the current month (next arrow disabled on the current month); changing basis resets scroll and
  legend; the provider dropdown lists clinic providers (first page shown, scrollable).
- **UX notes:** strong, information-dense view; but the bar labels are unreadable at month scale, there is no
  sort (e.g. longest first), no threshold line, and selecting a bar does nothing (no click-through to the note).
- **Kit mapping:** `chart` (`column`, stacked, many series, horizontal scroll) → **NEW: `stackedTimeline`** /
  extend `chart` with `stacked` + `series[]` + `legendToggle` + `virtualize`; filters → `combobox` ×2; month
  stepper → **NEW: `periodPicker`** (month-only mode); hover card → **NEW: `hoverCard`**.

### 4.1 Per-appointment hover card (tooltip, `role="tooltip"`)
- **Open:** pointer over a bar (Apex `dataPointMouseEnter` or the virtual bar's `mouseenter`); follows the pointer,
  flips left near the right edge, clamps to the viewport (380 × 240 px interview / 420 px transition).
- **Content:** see §4 "Hover card" — header (patient, visit date), facts (Provider, Service, Service #, Encounter,
  Status), basis block (INTERVIEW TIMES or TRANSITION HISTORY) with a bold Total row, optional warning line.
- **Gaps:** mouse-only (no keyboard focus on bars, nothing announced to screen readers), not clickable, cannot be
  pinned or copied.
- **Kit mapping:** **NEW: `hoverCard`** bound to a `chart` data point; keyboard focus on bars via the chart's
  arrow-key navigation.

## 5 AI Usage tab (`ai-usage`, Super Admin only)
- **Route / entry:** 4th dashboard tab, rendered only for users with the `SUPER_ADMIN` role. The header period
  selector stays visible and defines the window: `from` = first day, `to` = last day of the selected Day/Week/
  Month/Year; `granularity` = `month` for Year, otherwise `day`. Changing the clinic or the period reloads.
- **Purpose:** what the product's AI features (visit-note generation, lab extraction, letters, RPM scoring, …)
  cost, broken down by workflow → operation → model, by clinic and per record, with list prices and a "what if"
  cost calculator.
- **Look:** a self-contained mini-app with its own design tokens (paper `#f3f6f5`, ink `#111c24`, green
  `#00806a`, ochre `#c07b12`, blue, violet, red, slate; mono font for numbers, display font for headings), count-up
  number animations, staggered "rise" animations, all disabled under `prefers-reduced-motion`.
- **Layout:** top bar: **h1 "AI Usage"** + mono line **"{from} → {to}"** (or "loading…") + scope chip with the
  selected clinic name (grey "all" style when All clinics) → sub-tab nav (`aria-label="Report tabs"`, active tab
  `aria-current=true`, dark fill): **Detail** · **Per record** · **Pricing** (the code also has **Overview** and
  **Cost per record** tabs switched off, and a **Definitions** toggle hidden behind a flag) → content.
- **API:** `GET /ai-models/analytics/report?from=YYYY-MM-DD&to=YYYY-MM-DD&granularity=day|month[&clinicIds=…]`
  (Detail, Pricing presets), `GET /ai-models/analytics/entities?from&to&workflow=<path>[&clinicIds]` (Per record),
  `GET /ai-models/prices` (Pricing). Errors → generic HTTP error dialog/toast.
- **Loading:** skeleton (hero + KPI cards, or totals + bars) with `role=status` text **"Loading the window…"** /
  **"Loading the records…"** (Pricing also shows the "records" skeleton while prices load).
- **UX notes:** the server flags the current period as `partial`, but the charts do not hatch it (the hidden
  Definitions text promises they do), so a month in progress reads as a drop; the delta is hidden when the
  previous window has no data (year view); the measure toggle's label changes with the workflow ("Per record",
  "Per note", "Per report"…); amounts mix 2, 3 and 4 decimals in one panel; vendor/model identifiers are shown
  raw; the sub-app ignores the rest of the product's design system. Positive: every panel has a plain-language
  subtitle and foot note explaining how to read it — worth keeping.

### 5.1 Detail (default)
Observed for year 2026, Central Clinic: top bar **"AI Usage  2026-01-01 → 2026-12-31  [Central Clinic]"**; hero
**ESTIMATED SPEND $163.04** with note *"AI + AWS transcription, list prices dated to the call"* and split
**"AI $161.88 · AWS transcription $1.17 (15.2 min)"**, area chart with month ticks `Aug 2026 … Oct 2026` (y `$0.00 …
$150.00`); workflow cards (label in mono small caps · spend · per-unit cost · calls · records · share · AWS part):
ALL WORKFLOWS $163.03 · $0.285 per record · 28,802 calls · 572 records · 100% · incl. $1.17 AWS transcription ·
15.2 min; SOAP NOTE $153.68 · $0.416 per note · 27,939 calls · 369 notes · 94.3%; LABS & ORDERABLES $6.20 · $0.239
per report · 231 calls · 26 reports · 3.8%; INCOMING FAX EXTRACTION $0.494 · $0.041 per document · 49 calls · 12
documents; ORDER-ONLY INTERVIEW $0.672 · $0.021 per note · 232 calls · 32 notes; INSURANCE CARD EXTRACTION $0.279 ·
$0.020 per card · 15 calls · 14 cards; OFFICIAL LETTER; GEN-AI TOOLS; OTHERS. The measure toggle reads **Total |
Per record** for All workflows and **Total | Per note** etc. for a workflow (the unit noun comes from the
workflow). Month view (Oct 2026): window `2026-10-01 → 2026-10-31`, **$52.94** with a green delta chip **"▼ 51.5%"**
(vs September), daily area chart `1 Oct … 29 Oct` (stops at the clinic's today; the current, partial period is
not marked as partial), ALL WORKFLOWS $52.93 · $0.211 per record · 5,538 calls · 251 records. Day view
(29 Oct): **$0.96**, "AI $0.946 · AWS transcription $0.018 (13.8 s)" and the single-period message instead of a
chart. Remaining year-view workflow cards: OFFICIAL LETTER $0.222 · $0.056 per letter · 2 calls · 4 letters (incl.
$0.221 AWS transcription · 2.9 min); GEN-AI TOOLS $0.116 · $0.0029 per record · 40 calls; OTHERS $1.37 · $0.018 per
record · 294 calls · 75 records.

Panels observed (year, All workflows): **"Where All workflows spend goes"** — *"each row goes one step deeper ·
width is share of $163.03"*, 4 icicle levels (level 2 e.g. SOAP Note $153.68, Labs & Orderables $6.20, Others
$1.37 …; level 3 e.g. Preconsult $10.63, Consult $137.04, Citations $4.75, Export, "SOAP Note (direct)" $0.945,
Medications, Other Orders, Medication Safety …; level 4 e.g. Interview $10.44, Screening Questionnaire, Consult
Interview $65.26, Verification, SO Generation $14.93, Differential Diagnosis (multi-LLM) $35.61, Plan $18.48,
Billing $1.54; tile tooltip "Preconsult · $10.63"; level tags `L0…L3`); **"Every operation, sized by spend"** — *"56 operations that spent something ·
colour shows which part they belong to"* (treemap); **"Models used by All workflows"** — *"15 models · ranked by
spend"* (4 vendors; the top model ≈38 % of spend), legend = top 4 models + "11 other models" + "AWS
Transcription"; **"Operation tree"** — *"showing All workflows · the grey tag is the name a call is logged
under"* (48 rows expanded by default); **"Spend by period"** — *"stacked by clinic"* (legend: top 4 clinics +
"13 others"); **"Share of window"** — *"each slice is one clinic's spend · hover for its calls and rate"* (donut;
legend with shares, the current clinic 58.7 %). Selecting the SOAP NOTE card re-titles the panels ("Where SOAP
Note spend goes", "33 operations…", "Models used by SOAP Note — 14 models") and the measure toggle becomes
"Total | Per note".

1. **Spend hero** (`ai-spend-hero`): label from the server KPI "spend", big USD value (count-up), delta chip
   **"▲ 12%" / "▼ 8%" / "–"** vs previous window (green when good, red when bad; spend is good when down), optional
   note, split line **"AI $x · AWS transcription $y (n s/min/h)"** when transcription cost exists, and an **area
   chart "Spend"** (ochre, gradient fill, last point highlighted). With only one period in the window:
   *"There is only one {day|month} in this window, so there is nothing to plot yet. Pick a longer window, or a
   smaller step, to see how spend is moving."* USD format: `$0.00`; 3 decimals under $1, 4 under $0.01; `—` for
   null.
2. **Workflow hierarchy** (`ai-hierarchy-view`):
   - Panel **"Workflow"** — *"pick one to see everything it spends on"*; measure toggle **Total** | **Per {unit}**
     (Per-unit disabled with title *"This workflow produced no records in this window, so there is nothing to
     average"*; otherwise *"Show what one record costs, instead of the window total"*); a grid of scope buttons
     (first **All workflows**, then workflows in fixed order: visit note, labs, incoming fax, order-only, patient,
     insurance card, RPM score, official letter, gen-AI, others) each showing label, spend (or average per
     record), **"{calls} calls · {records} {noun}(s)"**, share **"{x}%"**, and AWS cost/audio when present; foot
     text explains *All workflows* averages "per record" across all record kinds.
   - Panel **"Where {scope} spend goes"** — *"each row goes one step deeper · width is share of $x"*: an
     **icicle** of up to 4 levels (tile width = share of spend, top-level colours green/ochre/blue/red, deeper
     levels shades of the parent, striped tile = "(direct)" spend of a parent step), tiles focusable with a
     `data-tip` tooltip "label · $x" (observed "Preconsult · $10.63"). Empty: *"This workflow spent nothing in this window."*
   - Panel **"Every operation, sized by spend"** — *"{n} operations that spent something · colour shows which part
     they belong to"*: ApexCharts **treemap**.
   - Panel **"Models used by {scope}"** — *"{n} models · ranked by spend"*: toggle **By part** | **By operation**,
     legend (top 4 models + "{n} other models" with a title listing them + "AWS Transcription"), **100 %-stacked
     horizontal bar** per part/operation (max 12 rows, *"{n} more … left out of the chart"*), table `Model ·
     Provider · Calls · Input tokens · Output tokens · Spend · Cost / call · Share` (share as an inline bar).
   - Panel **"Operation tree"** (flush table) — expandable tree (▸/▾ twisty buttons with `aria-expanded`), columns
     `Operation · Own calls · Total calls · Input tokens · Output tokens · Spend · Cost / call · AWS audio ·
     Share of workflow`, header tooltips explain each column (e.g. *"Calls this step made itself, not counting
     anything under it"*); in Per-unit mode headers read `Spend / note` etc. Empty row: *"Nothing in this workflow
     was used in this window."*
3. **Clinics** section — heading **"Clinics"** + red chip **"Not filtered by the clinic picker"** + *"All clinics,
   for the same period, so any one can be compared with its peers."*: panel **"Spend by period"** (*stacked by
   clinic*, stacked columns, top 4 clinics + "n others") and panel **"Share of window"** (*each slice is one
   clinic's spend · hover for its calls and rate*, donut with centre **"Window total"** and legend with %). If no
   clinic spent anything: callout **"Clinics — No clinic spent anything in this window."**

### 5.2 Per record (`ai-records-view`)
- Panel **"Cost per record"** — sub *"{n} {unit}s with billed AI or AWS usage, oldest first — one bar each · click a
  bar for its breakdown"* — with a select labelled **"Record"** listing the workflows (default: visit note;
  disabled while loading; changing it refetches) →
  totals: **Combined spend**, **AWS transcription** (when any; seconds), **{Unit}s** (count), **Average per
  {unit}**, **Not tied to one {unit}** (cost + calls; title *"Calls that read a whole report rather than one {unit}
  — counted in Combined spend, with no bar of their own"*), **AI API calls**, **Input tokens**, **Output tokens** →
  scrollable **column chart "Cost (USD)"**, one 16 px bar per record (green; **ochre for test or inactive
  patients**, legend "regular patient / test or inactive patient"), nice y-scale. Empty: *"No {kind} with billed
  AI or AWS usage in this window."*
- **Hover card:** record heading (patient name / title, or "Deleted record"), chips **Test patient** /
  **Inactive**, *"Visit date | Record date | First call · d MMMM y"*, Patient, Patient ID, Document, Provider,
  Service, Service #, Title, Encounter, Order note #, Official Letter #, Usage block (AI API calls, Input tokens,
  of which cached, Output tokens, AI cost, AWS transcription "n sec · $x", Unpriced AWS streams, **Combined
  cost**) and hint *"Click to see where this cost went"* / *"Breakdown is open below — click again to close it"*.
- **Click a bar:** opens panel (title = record heading, sub = Patient ID · detail · Encounter · Service # · Order
  note # · Letter # · provider · date) with **Close** button, totals (Combined cost and "% of the window", AWS,
  AI API calls, Input tokens "(n cached)", Output tokens) and an operation tree table `Operation · Own calls ·
  Total calls · Input tokens · Output tokens · Spend · Cost / call · Share of record`.
- **Note:** this sub-tab could not be opened in the guarded browser (its label contains "record", a word the
  guard treats as a commit and swallows) — documented from code.

### 5.3 Pricing (`ai-pricing-view`)
- Panel **"What would one {unit} cost?"** — sub *"{preset}, this window's average {unit} · every priced model at
  this size, cheapest first · green bars were used in this window"*: fields **Size of** (select: *Custom*, *All
  calls · avg call: {in} in ({cached} cached) / {out} out*, and one entry per workflow with records), **Input
  tokens** (number, min 0, step 100, default 1 000), **of which cached** (max = input; title *"Part of the input the
  vendor served from its prompt cache — billed at the cached rate where one exists"*), **Output tokens** (default
  500); legend *used in this window* (green) / *not used* (slate); horizontal bar chart "Per call" sorted
  cheapest first with `$` data labels and a tooltip *"in $x · cached $y · out $z"*. Typing switches the preset to
  Custom.
- Panel **"List prices"** — *"USD per 1M tokens, in force today · grouped by provider · click a rate to copy it"*:
  table `Model · Provider · Input · Output · Cached input · Since`; rates are copy buttons (✓ feedback for 1.5 s);
  "= input" when no cached rate; **"not priced yet"** for models without a price.
- **Observed (year window):** title **"What would one call cost?"**, sub *"All calls, this window's average call ·
  every priced model at this size, cheapest first · green bars were used in this window"*; **Size of** options:
  `Custom` · `All calls · avg call: 6,152 in (624 cached) / 665 out` (default) · `SOAP notes · avg note: 472,027 in
  (48,638 cached) / 49,982 out` · `Order notes · avg note: 28,312 in (824 cached) / 1,446 out` · `Incoming fax
  extraction · avg document: 16,754 in / 3,985 out` · `Lab & orderable extraction · avg report: 61,285 in (1,200
  cached) / 18,152 out` · `Insurance card extraction · avg card: 2,040 in / 1,738 out` · `Official letters · avg
  letter: 501 in / 44 out`; the three number fields are pre-filled from the chosen preset (6152 / 624 / 665) and
  "of which cached" is capped at the input value; bar labels run from `$0.0003` to a few cents per call. **List
  prices** table: 62 models, the first rows "not priced yet", priced rows like `$3.00 · $15.00 · $0.300 ·
  2026-01-01` (input · output · cached input per 1M tokens · effective date).
- **Formula (from code):** cost per call = (input − cached)/1e6 × input rate + cached/1e6 × (cached rate or input
  rate) + output/1e6 × output rate.

### 5.4 Hidden / switched-off views (from code)
- **Overview:** spend hero + "Break spend down" button, a "Cost per {unit}" teaser, KPI cards with sparklines and
  deltas, caveats *"{n} calls have no price — spend is an understatement, nearer $x if they billed at the going
  rate"* and an outlier alert *"{model} costs {k}× the going rate at $x a call — y% of calls, z% of spend"* with
  "Break it down".
- **Definitions:** a glossary of every metric (Record with AI, Cost per record, Contribution, AI call, Reported
  call, Success, Tokens, Cached input, Estimated spend, Unpriced call, Clinic attribution, Tokens per call,
  Subtree/Direct calls, Workflow, Period) plus "traps" and "gaps" (e.g. *"Spend is list price, not the
  invoice"*, *"Null tokens are not zero tokens"*, *"The current period is short"*). Worth carrying into the new
  product as inline metric help.
- **Kit mapping (whole tab):** `tabs` (pills) · `chart` (`area` hero; needs stacked/100 %/horizontal/treemap/
  donut variants) · **NEW: `kpiCard`** with **NEW: `deltaBadge`** · **NEW: `icicle`** (hierarchical share bar) ·
  **NEW: `treeTable`** (expandable rows with share bars) · `dataTable` · `facts` (totals) · **NEW: `hoverCard`** ·
  `emptyState` · skeletons.
   (loading), `sa-46-ai-detail-scroll-0…
  (all Detail panels top to bottom), `sa-47-ai-pricing-scroll-0….

## 6 Reports (`app-reports`)
- **Route / entry:** `/dashboard/reports`. Top nav **More › Administration › Reports** (icon `bar_chart`, last item
  of the Administration group).
- **Roles:** route guard and menu need `VIEW_REPORTS` ("Open Reports: list the reports of each type you hold").
  SA ✓ (bypass). **RC, MA, HP ✗** — their tokens carry a legacy key `REPORTS_VIEW_REPORTS` that the front end does
  not know, so the menu item is hidden and the URL redirects to the role's landing page (observed: RC →
  `/dashboard/visits`, MA → `/dashboard/service-instances`; HP → `/dashboard/service-instances` per code/inventory). Generating needs one of the per-type keys (below); with none of them
  the "Generate report" button is disabled. `AUDIT_READ_ONLY_ACCESS` (view-only users) also disables it; for
  such users the HTTP interceptor additionally blocks every write call with the message *"This action is not
  available for auditors. {METHOD}:{url} operations are restricted."* *(from code)*.
- **Purpose:** generate dated management reports for the selected clinic and download them later.
- **Layout ("worklist" shell, observed):** dark navy hero = **h1 "Reports"** + subtitle **"Generate and download
  reports for the selected clinic."** + meta top-right **"Central Clinic · Wed, Oct 28"** (clinic name · browser
  date) → toolbar inside the hero: full-width search box (placeholder **"Search reports"**, 300 ms debounce, `Esc`
  clears, × "Clear search") and primary button **"+ Generate report"** → white card with the table (column
  headers in small caps) → footer **"Showing 1–10 of 145 reports"**, **"Per page"** native select (10/25/50) and
  ‹ › buttons. The table's own title/search/refresh/column-filter chrome is hidden.
- **Table columns (all sortable, server-side):**

  | Column | Source | Format |
  |---|---|---|
  | Report name | `reportName` | server-built "TYPE NAME - period", e.g. `PATIENT LEAD SOURCE REPORT - 10/23/2026`, `CDS DAILY REPORT- 10/20/2026`, `APPOINTMENT STATUS REPORT - October 2026`, `CDS MONTHLY REPORT-October 2026` (inconsistent spacing) |
  | Type | `reportType` | `APPOINTMENT_STATUS_REPORT`→**Appointments**, `PATIENT_LEAD_SOURCE_REPORT`→**Lead Source**, `PAYMENT_RECONCILIATION_REPORT`→**Payment Reconciliation**, `CDS_REPORT`→**CDS** |
  | Period (date range) | `periodLabel` | `MM/DD/YYYY – MM/DD/YYYY` (a daily report shows the same date twice) |
  | Generated on | `createdAt` | `MM/DD/YYYY, h:mm AM` in the clinic time zone |
  | Generated by | `generatedByName` | staff name or `—` |
  | PDF | `pdfUrl` present? | **Available** / **Unavailable** |
  **ACTIONS** column: a "⋯" button (aria-label **"More actions"**) opening a small popover menu (the row is
  highlighted while it is open) with **Download PDF** (icon `download`, only when a PDF exists) · **Download
  Excel** (icon `table_view`, only for Appointment Status reports with an Excel file). Rows with neither have an
  empty menu. Observed rows all had a PDF; `excelUrl` was null on the first page.
- **Paging/sort/search:** page size 10 (options 10/25/50), default sort `createdAt desc`, search → `searchString`.
- **Empty state:** **"No reports generated yet. Select a date range and click Generate."**
- **Actions:**
  - **Generate report** → §6.1; on close with a payload → `POST /generated-reports/generate` (not exercised) →
    while running a full-card overlay with spinner **"Generating report…"**; success toast **"Report generated
    successfully"**, list reloads to page 1 and the PDF opens in a new tab; if the server saved the report but
    could not render it: warning **"Report saved, but the PDF could not be generated. You can retry once the
    report server is available."**; failure: error toast with the server message or **"Failed to generate
    report"** *(from code)*.
  - **Download PDF** → authenticated GET `/reports/get-file` for `pdfUrl`, opened in a new tab; missing →
    warning **"PDF is not available for this report"**.
  - **Download Excel** → authenticated GET `/reports/get-file`, saved as `report.xlsx`; for other types →
    warning **"Excel download is only available for Appointment Status reports"**.
  - List load failure → error toast with server message or **"Failed to load reports"**.
- **API (observed):** `GET /generated-reports?page=1&per_page=10[&searchString=…]&sort=createdAt&order=desc` →
  `{ records[{reportType, reportName, periodLabel, pdfUrl, excelUrl|null, generatedByName, createdAt}], meta{total,
  count, per_page, page, pages} }` (no record id is exposed); sorting by Type sends `sort=reportType&order=asc`.
  During the visit, the search and re-sort calls returned **502** and the page showed the red toast **"Failed to
  load reports"** (bottom-centre, "Close") while keeping the previous rows — there is no inline error or retry; `POST /generated-reports/generate {reportType, reportPeriod, periodStartDateInt,
  periodEndDateInt}`; `GET /reports/get-file` (file stream).
- **UX notes:** no filter by type/period/author; "Report name" is server-generated; no regenerate/delete; download
  only through a hidden row menu; a whole-page overlay blocks the list while generating; Excel only for one type.
- **Kit mapping:** `pageHeader` (meta line) · `searchBar`/`combobox` (simple) · `dataTable` (sortable, row menu,
  `status` for PDF availability) · `pagination` · `emptyState` · `dialog` · **NEW: `rowActionsMenu`** · toast.

### 6.1 Generate report dialog (`app-generate-report-dialog`)
- **Open:** toolbar **Generate report** (600 px, max 96 vw, autofocus). Close: × (aria "Close"), **Cancel**, Esc.
- **Fields:**

  | Label | Control | Required | Options | Default | Notes |
  |---|---|---|---|---|---|
  | Report type | select (outline) | yes (always has a value) | **CDS Report** (`REPORT_GENERATE_CDS`), **Appointment Status Report** (`REPORT_GENERATE_APPOINTMENT_STATUS`), **Patient Lead Source Report** (`REPORT_GENERATE_LEAD_SOURCE`), **Payment Reconciliation Report** (`REPORT_GENERATE_PAYMENT_RECONCILIATION`) — only the types the user holds | first allowed type | permission-filtered list |
  | Period | report period selector §6.2 | yes | Day · Week · Month · Year · Custom | **Month** (current) | |
  | From / To (Custom only) | read-only date inputs opening a date picker, placeholder `dd/mm/yyyy` | both | — | empty | To's minimum = From; picking a From later than To clears To |
- **Validation:** "Generate report" (icon `description`) is disabled until the period is valid — for Custom both
  dates set and From ≤ To; no inline error messages. Observed: enabled for Day/Week/Month/Year, disabled (pale) on
  Custom until both dates are picked.
- **Observed layout:** title **"Generate report"** + × → outlined select **"Report type"** (default **CDS
  Report**, ✓ on the selected option; all four types listed for SA) → section label **"PERIOD"** → period toggle
  (Month active) → navigator **"‹ October 2026 · 10/01/2026 – 10/31/2026 ›"** → actions **Cancel** (outlined) and
  **Generate report** (blue, document icon). Custom shows **"Custom range"** and two read-only boxes **FROM** /
  **TO** (`dd/mm/yyyy`); clicking a box opens a Material calendar popup (Monday-first, header `29/10/2026`, today
  circled) over the dialog.
- **Submit payload (from code):** `{ reportType, reportPeriod: DAILY|WEEKLY|MONTHLY|YEARLY|CUSTOM,
  periodStartDateInt: YYYYMMDD, periodEndDateInt: YYYYMMDD }`.
- **Kit mapping:** `dialog` + `field` (select) + **NEW: `periodPicker`** (with `custom` range via `calendar`
  `mode: range`).
  , `sa-67-generate-day|week|month|year|.

### 6.2 Report period selector (`app-report-period-selector`)
- **Control:** section label **"PERIOD"** (configurable) → grey track with 5 equal buttons **Day / Week / Month /
  Year / Custom** (active = blue `#2563eb`, white text) → navigator box: `‹` (aria "Previous period") · title ·
  grey range subtitle · `›` (aria "Next period"); Custom replaces the navigator with title **"Custom range"** and
  two date boxes **FROM** / **TO**.
- **Observed titles:** Day `10/29/2026`; Week `Oct 25–31, 2026` + `10/25/2026 – 10/31/2026` (‹ → `Oct 18–24, 2026`,
  › › → `Nov 1–7, 2026`); Month `October 2026` + `10/01/2026 – 10/31/2026` (‹ → September, › › → November); Year
  `2026` + `01/01/2026 – 12/31/2026`. Future periods are allowed. Note the week here is **Sunday–Saturday** while
  the custom calendar starts weeks on **Monday**.
- **Titles and ranges (from code):** Day → clinic date (no subtitle); Week → **Sunday-to-Saturday** week,
  e.g. `Oct 25–31, 2026` / `Oct 26 – Nov 1, 2026` / `Dec 27, 2026 – Jan 2, 2027`, subtitle `MM/DD/YYYY –
  MM/DD/YYYY`; Month → `October 2026` + subtitle `10/01/2026 – 10/31/2026`; Year → `2026` + `01/01/2026 –
  12/31/2026`; Day → `MM/DD/YYYY` title, no subtitle. No bounds (can go into the future). The Custom date inputs,
  however, use **dd/MM/yyyy** (en-GB adapter) — two date formats in one dialog.
- **UX notes:** two different period pickers exist in the product (dashboard: week-of-month, US; reports: Sun–Sat
  weeks, en-GB dates) — the new design must have one.
- **Kit mapping:** **NEW: `periodPicker`**.

## 7 Visit Note State Transitions — statistics page (`app-soap-note-state-transition`)
- **Route / entry:** `/dashboard/stats` — no menu item anywhere; reachable only by URL. The route has the generic
  staff guard but **no permission key** (the route table that lists `VIEW_DEPARTMENTS` for it is wrong — that key
  belongs to the next route) *(from code)*. The same table is also a Settings tab **"Visit Note State
  Transitions"** (§7.1).
- **Roles:** see observed matrix in §7.1 / Rules (server may still restrict the data).
- **Purpose:** for every visit note, when it first reached each workflow state — the raw data behind the signing
  bottleneck metrics.
- **Layout:** white page, gradient sky-blue hero card (**h1 "Visit Note State Transitions"**, subtitle **"Track and
  analyze state transitions for Visit notes. Each state is recorded only once when first reached."**, big
  `timeline` icon) → section header (`history` icon, **h2 "State Transition History"**, pill **"{n} records"**) →
  general table (title **"Visit Note State Transitions"**, search, refresh, column filter, pagination).
- **Columns:** `Visit Note #` (number or `N/A`) · `Patient Name` · `Service #` (or `-`) · then one column per state
  in workflow order, each showing the **earliest** timestamp the note reached that state (`MM/DD/YYYY, h:mm AM`,
  clinic time zone) or `-`: **Start**, **Pre-Consult (Interview)**, **Pre-Consult (Editable)**, **Pre-Consult (Complete)**, **Visit
  Note (Interview)**, **Visit Note (Multi-LLM Assessment)**, **Visit Note (Editable)**, **Visit Note
  (Generation)**, **Visit Note (Plan Finalized)**, **Completed**, **Cancelled**, **Closed**. Only the first three
  columns are sortable; none filterable in config.
- **Paging:** 10 per page (5/10/25/50/100). Search → `searchString`.
- **Pivot rule (from code):** the API returns one row per transition; the UI groups them by `soapNoteId` **within
  the current page**, so a note whose transitions straddle two API pages appears twice and the record count
  ("{n} records") counts transitions, not notes.
- **Row action:** context menu **"View Details"** (icon `visibility`; observed as an eye icon button) → navigates
  to `/dashboard/visit-note/{id}`.
- **Observed API:** `GET /soap-note-state-transition?page=1&per_page=10` returned **30** transition records for
  one page (the server pages by note, the UI pivots them into ~10 rows); `meta{total, count, per_page, page,
  pages}`; header count "4493 RECORDS".
- **Empty:** search-off icon + **"No state transition records found"**, footer **"Showing 0 of 0 records"**, pill
  **"0 RECORDS"**. **Errors (observed):** when the API answered 502, a modal **"Error"** dialog (red ! icon) printed
  the raw HTML of the gateway error page (`<html><head><title>502 Bad Gateway</title>…` including the padding
  comments) with a full-width **Close** button — raw server output shown to users is a defect to avoid.
- **Observed chrome:** table header row shows the title "Visit Note State Transitions" with a search icon (search
  expands on click), column headers in small caps, footer "Showing x of y records", **"Per page"** select showing
  **5** (although the config default is 10) and ‹ › buttons. Observed with data: pill **"4493 RECORDS"** and
  "4493 records" at the right of the table title; rows show the visit-note number (4 digits), patient name,
  service number or `-`, then `10/28/2026, 9:03 PM`-style timestamps or `-` per state column; rows are ordered
  by most recent activity (not by note number); the 15 columns overflow horizontally (only ~9 fit at 1440 px).
- **API:** `GET /soap-note-state-transition?page&per_page[&searchString][&sort&order][&filters=JSON]` → `{ records[
  {soapNoteId, state, transitionTimestamp, soapNote{soapNoteNumber, patient{user{fullName}},
  appointment{serviceInstance{serviceNumber}}}}], meta{total} }`. The service also has create/update/delete
  endpoints (`POST`, `PATCH /{id}`, `DELETE /{id}`) that this page never calls *(from code)*.
- **UX notes:** 15 columns of timestamps is unreadable — durations between states (what users want) are not
  shown; the hero is oversized; the route is undiscoverable; record count ≠ visit-note count.
- **Kit mapping:** `pageHeader` · `dataTable` (many columns, sticky first columns, horizontal scroll) ·
  **NEW: `stateTimeline`** (per-row state progression with durations) as the better visual.

- **Roles observed:** SA and RC open the page and get data (RC: same "4493 RECORDS"); MA opens the page (no
  redirect) but its data call hit a 502 during the visit, so MA's server-side access is unconfirmed; **HP opens
  the page and gets the full data too** (4493 records) — the page and its API have no role restriction at all.

### 7.1 Settings › "Visit Note State Transitions" tab
- Same `soap-note-state-transition-table` inside the Settings page; tab needs
  `SETTINGS_TAB_VISIT_NOTE_STATE_TRANSITIONS` (RC, MA, HP hold it; SA bypass).

## 8 Settings › Audit Logs (`app-audit-logs`)
- **Route / entry:** `/dashboard/settings` (profile menu › **Settings**, which opens `/dashboard/settings/roles`)
  → left vertical tab list → **"Audit Logs"**. The tab cannot be deep-linked (the `?tab=` parameter only maps the
  "custom medications / lab tests" tabs) *(from code)*.
- **Roles:** Settings needs `VIEW_SETTINGS` (all four roles hold it); the tab is added when the user has
  `AUDITTRACES_READ_RECORD` ("Tab: Audit Logs") — **all four roles hold it**, so receptionists, MAs and providers
  can browse the whole tenant's audit trail including IP addresses and payloads. `AUDIT_READ_ONLY_ACCESS` is a
  different key ("View only: block every save, send and delete; hide Administration") that makes the whole app
  read-only for auditors; it does not gate this tab.
- **Settings page frame (observed, owned by the Settings group):** left vertical list of tab buttons, every one
  with the same `group` icon (active = tinted background, `aria-current="page"`), content on the right; it opens
  on "System Lab Tests". For SA the list reads: System Lab Tests, Common Lab Tests, Diagnosis Keywords, Lab Tests
  Catalog, System Imaging Tests, System Procedures, System Vaccinations, Results, Result Option Sets, Cpt Code,
  Appointment & service state transitions, Visit Note State Transitions, External Providers, System Health, Fax
  Testing, Developer Tools, Cities, EHI Export, **Audit Logs**, then SA-only Permission Matrix, User Permissions,
  Notification Deliveries, Clinic Holidays, User Preference Defaults, AI Models, **AI Model Analysis**, Custom
  Added Lab Tests *(order from code; first part observed)*. "Audit Logs" sits ~19th in an unsorted list.
- **Roles observed:** the "Audit Logs" tab is listed for all four roles; RC's and HP's audit tables loaded the
  full tenant trail (HTTP 200, same columns, rows of other users including SA's "View Patient" actions) —
  confirming that non-admin staff can read every user's actions and IP addresses. Non-SA Settings lists are shorter (RC: 18 tabs ending with Cities,
  Audit Logs; MA: 17 tabs — no Cities); SA-only tabs (Permission Matrix … AI Model Analysis) are absent.
- **Purpose:** forensic trail — who did what, when, from where, and which database rows changed.
- **Layout:** toolbar: **"Detail Level"** select (**Verbose** = 1 (default), **Standard** = 2, **Mutations Only** = 3)
  + **Refresh** button → Material tab group **"Trace Logs"** | **"Query Engine"** → (when a trace is selected) a
  **Detailed Logs** panel below the tabs.

### 8.1 Trace Logs (default sub-tab)
- **Table "Action Logs"** (search, refresh, column filter, pagination 10 of 5/10/25/50, no row menu, default sort
  `createdAt desc`):

  | Column | Type / filter | Format |
  |---|---|---|
  | Action | select filter over **566** action codes (e.g. `VIEW_PATIENT`, `UPDATE_SOAP_NOTE`, `GENERATE_…`) | humanised: "View Patient"; "Soap Note" → "Visit Note" |
  | Module | select filter **AUTH, SCHEDULING, BILLING, PATIENT, ADMIN, SYSTEM, SOAP_NOTE, ENCOUNTER** | badge |
  | Status | select **SUCCESS / FAILURE** | badge green (success) / red (destructive) |
  | Actor | select **USER, AI, SYSTEM, GUEST** | text |
  | User | – | user name or id or `—` |
  | Duration | sortable | `{n}ms` |
  | IP Address | – | IPv4/IPv6 or `—` |
  | Date & Time | sortable | `MM/DD/YYYY h:mm:ss AM` + zone abbreviation (clinic time zone) |
- **Observed (SA, Verbose):** table title **"Action Logs"** + search icon, **"267753 records"** at the right;
  Action/Module/Status/Actor headers carry a `filter_list` button; cells are humanised ("View User Ui Preference",
  module "Admin" / "Scheduling" / "Patient" / "Visit Note", actor "User"), Status is a solid green **SUCCESS**
  pill, Duration `60ms`, IP an internal address (all requests showed the same proxy IP), Date & Time
  `10/29/2026 5:10:34 AM GMT+14`. Footer "Showing 1–10 of 267,753 records", "Per page" (shows 5 while 10 rows are
  listed — display bug). The page is dominated by the app's own reads (e.g. "View User Ui Preference" on every
  screen), so real user actions are hard to find at the default level.
- **Column filter popover (observed):** title **"Filter Action"**, a **Search** box, a checkbox list of the
  humanised values (multi-select), buttons **Clear** and **Apply**. Applying sends
  `filters={"action":[…]}`.
- **Row click** → highlights the row and loads the trace's detailed logs (§8.1.1). Empty: **"No audit traces
  found"**.
- **Verbose level** is sent as `verbose_level` and changes how many traces/logs the server returns (1 everything …
  3 only mutations) *(inferred from labels)*.

#### 8.1.1 Detailed Logs panel
- Header: `description` icon, **h3 "Detailed Logs"**, subtitle **"{Action} — {MODULE} {STATUS}"** (status pill
  green/red), close × button (resets the panel).
- **Table "Detailed Logs"** (no search; filter; pagination 10 of 5/10/25/50; default sort `sequence asc`):
  `#` (sequence) · `Model` (filterable text) · `Operation` (select **CREATE / UPDATE / DELETE / READ**, coloured
  cell) · `Record ID` · `Payload` (for UPDATE in diff form: **"{n} field(s) changed"** / **"No changes"**; otherwise
  the first 120 chars of the JSON with `…`).
- **Row menu:** **View Details** (opens §8.3) · **Copy Record ID** (clipboard; snackbar **"Record ID copied to
  clipboard"** / **"Failed to copy to clipboard"**, 3 s, action "Close").
- Empty: **"No detailed logs found for this trace"**.
- **Observed:** subtitle "View User Ui Preference — ADMIN SUCCESS" (module shown raw here, humanised in the table
  above); rows `0 · UserUiSystemDefaults · Read · — · —` and `1 · UserUiPreference · Read · …` (sequence starts at
  0; READ logs carry no record id/payload). Trace ids look like `audit-job-282591` (not UUIDs).

### 8.2 Query Engine sub-tab (`app-audit-query-panel` + results)
- **Fields (all optional, Enter runs the query on text fields):**

  | Label | Control | Icon | Placeholder / hint |
  |---|---|---|---|
  | Record ID | text | `fingerprint` | `e.g. sn-abc123` |
  | Model | text | `table_chart` | `e.g. Diagnosis` |
  | User ID | text | `person` | `e.g. user-xyz` |
  | Module | select | – | **All Modules** + the 8 modules |
  | Action | select | – | **All Actions** + 566 actions (humanised) |
  | Date From (Local Timezone) | datetime-local | `calendar_today` | hint = local zone, e.g. `CDT (America/Chicago)` |
  | Date To (Local Timezone) | datetime-local | `event` | same hint |
  Buttons: **Clear** (stroked, `clear` icon, disabled until something is set or results are shown) · **Run Query**
  (primary, `search` icon). Dates are converted to ISO UTC.
- **Results section** (after Run): `query_stats` icon, **h3 "Query Results"**, **"{n} matching log(s) found — page
  x of y"**, own ‹ x / y › pager (20 per page) and a table **"Query Results"** (10/20/50/100): `Model` ·
  `Operation` (badge: CREATE green, UPDATE amber, DELETE red, READ grey) · `Record ID` · `Action` (humanised) ·
  `Module` (badge) · `User` · `Status` (badge) · `Date`. Loading **"Searching…"**; empty **"No logs match your
  query"**. Row menu: **View Trace Logs** (opens the Detailed Logs panel for that log's trace) · **View Details** ·
  **Copy Record ID**.
- **Observed query form:** prefix icons overlap the floating labels of the three text fields (reads "ecord ID",
  "odel", "ser ID" — visual bug); date fields show the browser's `dd/mm/yyyy, --:-- --` mask with the hint
  "CDT (America/Chicago)" (browser zone, while the rest of the screen uses the clinic zone GMT+14); the Module
  select lists raw codes (AUTH … ENCOUNTER) while the Action select lists 566 humanised actions plus "All Actions"
  with no search; **Clear** becomes enabled once any field is set. A query by Module = PATIENT showed
  **"Searching…"** for several seconds (slow tenant-wide search).
- **API (observed):** `GET /audit-traces?page=1&per_page=10&verbose_level=1&sort=createdAt&order=desc
  [&searchString][&filters=JSON]` → `{records[{id, tenantHost, module, action, userId, userName, actorType,
  ipAddress, userAgent, createdAt, durationMs, status, hasMutationLogs bool}], meta{total, count, per_page, page,
  pages}}`; `GET /audit-traces/audit-job-282591/logs?page=1&per_page=10&verbose_level=1&sort=sequence&order=asc` →
  `{records[{id, model, recordId, operation, newValue, sequence, createdAt, auditTraceId}], meta}`; `GET
  /audit-traces/logs/search?page&per_page[&recordId][&userId][&module][&action][&model][&dateFrom][&dateTo]` →
  `{records[{model, operation, recordId, newValue, traceId, traceAction, traceModule, traceUserId, traceUserName,
  traceActorType, traceStatus, traceCreatedAt}], meta{total}}`.

### 8.3 Audit log detail dialog (`app-audit-log-detail-dialog`)
- **Open:** "View Details" on a detailed-log or query-result row (min-width 90 vw, max-height 90 vh).
- **Title:** operation icon (`add_circle` / `edit` / `delete` / `visibility`) + label **Created / Updated / Deleted /
  Read** (coloured by operation) + model name + record id.
- **Body:** for UPDATE logs in compact diff form `{field: {before, after}}`: **"{n} field(s) changed"** then one row
  per field with badge **ADDED** / **REMOVED** / **CHANGED**, the field path and `old → new` (`arrow_right_alt`)
  or the single value; none → **"No differences detected"** (`check_circle`). Otherwise the payload as
  pretty-printed JSON, or **"No data associated with this log entry"** (`info`).
- **Actions:** **Close**.
- **Kit mapping (§8):** `tabs` · `dataTable` (filters per column, row click, row menu) · `filters` (inline form) ·
  `field` (text/select/datetime) · `status` (badges) · `dialog` · **NEW: `diffViewer`** (field-level before/after
  with added/removed/changed badges) · **NEW: `jsonViewer`** · **NEW: `masterDetail`** (table + detail panel) ·
  snackbar/toast.
- **UX notes:** two levels of jargon (trace vs log, verbose level 1–3); the Query Engine's 566-item Action
  dropdown has no search (the column filter does); module codes are raw in one place and humanised in another;
  the detail panel appears below the whole table, far from the clicked row; the default view is flooded by
  the app's own background reads; IPs and payloads visible to every role; two time zones on one screen.
  ,  (the detail dialog was not reached in the browser — the
  sampled logs were READ entries without payload — so §8.3 is from code).

## 9 Settings › AI Model Analysis (`ai-model-analysis`, SA only)
- **Route / entry:** `/dashboard/settings` → tab **"AI Model Analysis"** (added only for `isSuperAdmin`), next to
  "AI Models" (the model catalogue CRUD, owned by the Settings group).
- **Purpose:** operational health of AI calls (volume, failures, tokens) — complements the cost-oriented AI Usage
  tab.
- **Filters card:** **From** / **To** (date pickers), **Models** (multi-select; option = label + provider hint),
  **Operations** (multi-select), **Outcome** (All / Successful / Failed), **Group by** (Day / Week / Month); preset
  buttons **7 days**, **30 days** (default), **90 days**, **1 year** (preset also picks granularity: >120 days →
  month, >45 → week, else day); **Reset** (`restart_alt`, warn) and **Refresh** (`refresh`, primary). Every change
  reloads.
- **Metric cards (8, each with an ⓘ tooltip):** Total Calls (*Provider invocations, including retries and
  fallbacks*), Successful, Failed (red accent), Failure Rate (`{x}%`, red accent), Input Tokens, Output Tokens,
  Total Tokens (*Input plus output*), Reporting Calls (`{reported} / {calls}`, *Calls that reported token usage.
  Others are not counted as zero.*).
- **Charts:** **Calls Over Time** (stacked area, Successful blue / Failed red, full width), **Token Usage by Model**
  (horizontal stacked bars Input/Output, top 10), **Calls by Operation** (horizontal distributed bars, top 10, data
  labels), **Provider Share** (donut, % labels), **Failure Rate by Model** (columns, %, max 100, top 10 with calls);
  each with **"No calls in this range"** / **"No token usage reported in this range"** empty text.
- **Tables:** **By Model** and **By Operation** (`Model|Operation · Calls · Failed · Tokens · Share` with share bar);
  **Recent Calls** (`When` "MMM d, HH:mm:ss" · `Model` (+provider) · `Operation` · `In` · `Out` · `Status`
  **Success** / **Failed** with error message tooltip). Empty rows **"No calls in this range"**.
- **API:** `GET /ai-models/analytics/filters` → `{models[{value,label,provider}], endpoints[{value,label}],
  providers[]}`; `GET /ai-models/analytics/summary?from&to&granularity[&aiModelIds][&endpoints][&outcome]` →
  `{totals{calls, successes, failures, failureRate, inputTokens, outputTokens, totalTokens, reportedCalls},
  timeline[{label, successes, failures}], byModel[{key,label,provider,calls,failures,failureRate,inputTokens,
  outputTokens,totalTokens}], byEndpoint[…], byProvider[{label,calls}]}`; `GET
  /ai-models/analytics/recent-calls?…` → `[{aiCallLogId, createdAt, alias, provider, endpoint, inputTokens,
  outputTokens, errorMessage}]`.
- **Observed (SA, default 30 days):** From **9/28/2026**, To **10/28/2026** (browser date, one day behind the
  clinic's "today"), Group by **Day**; cards TOTAL CALLS **13,101** · SUCCESSFUL **11,110** · FAILED **1,991** ·
  FAILURE RATE **15.2%** · INPUT TOKENS **101,005,286** · OUTPUT TOKENS **7,657,053** · TOTAL TOKENS
  **108,662,339** · REPORTING CALLS **11,110 / 13,101** (cards: blue left border, red for Failed/Failure Rate, ⓘ
  tooltip); "Calls Over Time" area chart with `2026-09-28 …` x labels and a Successful/Failed legend; Recent Calls
  shows 50 rows. Filter lists come from `/ai-models/analytics/filters` (62 models, 66 operations, 8 providers).
  The Models / Operations / Outcome fields render their label inside an empty select (label does not float —
  visual glitch). Note the "Reset" label is a word the guard treats as a commit, so it was not clicked.
- **Kit mapping:** `filters` (inline, presets) · **NEW: `kpiCard`** (with hint tooltip, tone) · `chart`
  (area/bar/donut variants) · `dataTable` with share bars · `status`.

## 10 Analytics widgets reused by other modules (from code)
These selectors were listed for this group but are mounted outside the dashboard; documented here as reusable
patterns (their host screens belong to the PHR, RPM and visit-note groups).

| Widget | Where mounted | Inputs / behaviour | States / texts | Kit mapping |
|---|---|---|---|---|
| `app-stats-card` | **nowhere** (defined, never used) | title, value, icon (+iconColor), description, trend `up/down/neutral` + trendValue (`trending_up/down` icon, green/red), colours per instance | – | **NEW: `kpiCard`** (simple tier) — drop the per-instance colour props |
| `app-data-card` | PHR dashboard vitals grid (e.g. oxygen support, head circumference cards) | title, icon on a tinted disc, value (3xl bold) + unit, description, timestamp (`MM/dd/yyyy, h:mm a`) or date/time strings | border hover shadow | `card` (`compact`) / **NEW: `kpiCard`** (metric with unit + "as of" time) |
| `app-notes-card` | PHR (patient summary) | loads `GET /notes?page=1&per_page=10000&filters={"patientId":…}`; grid 1/2/3 columns of note cards (text, `MM/dd/yyyy, h:mm a`, provider name); click emits `cardClick(patientId)` | **"No notes found."** | `card` grid + `emptyState`; avoid per_page=10000 |
| `app-apex-line-chart` | RPM trend dialog, PHR vitals trend, patient-report review | thin wrapper over ApexCharts line: series, chart, xaxis, yaxis, markers, dataLabels, stroke, grid, title, tooltip (+ custom tooltip function) | – | `chart` (`line`) |
| `app-trend-graph-dialog` | RPM AI dashboard (patient row → trend) | patient header + close; tabs **Vitals** (vital select BP mmHg / HR bpm / RR rpm / Temp °F / Weight lbs / BMI kg/m², embedded vital trend with ranges 24h/48h/7d/30d/90d) · **EWS Scores** · **Triage Score** (lazy-loaded per tab; card with live badge, current vs previous score, range chips 24h/48h/7d/30d, line chart "Score" with datetime axis `MMM dd, HH:mm`, auto-picks the smallest range that contains the newest point); live refresh on `RPM_SCORE` socket events and reconnect | "Loading trend...", "Failed to load EWS history.", "Failed to load Triage history.", "No EWS scores recorded in the selected period.", "No Triage scores recorded in the selected period." | `dialog` + `tabs` + `chart` (`line`, datetime) + **NEW: `rangeChips`** |
| `app-progress-bar` | visit-note AI steps (investigative flow-chart etc.) | simulated progress to 90 % over `loadingTime` (default 8 s), rotating status messages per `statusType` (citations, medication safety, diagnoses, multi-LLM assessment, diagnosis consensus, complexity/CPT, default), time left, optional **Cancel**, optional info cards; jumps to 100 % "Completed Successfully" when the call finishes | role `progressbar` 0–100 | **NEW: `progressOverlay`** (indeterminate-honest progress with steps, cancel) |
| `app-verification-progress-ring` | visit note › differential diagnosis header | 28 px ring button: unverified count / total, percent while active, tick when all verified; tooltip texts: *"Verifying against the ICD-10 database — {n} to go"*, *"All {n} verified against the ICD-10 database — click to check again"*, *"Nothing to verify"*, *"{n} of {total} not verified yet — click to check now"*, *"Verification is off — turn on Auto Verification in AI settings"*, or a lock reason; emits `verifyRequested` | `is-active`, `is-clear`, `is-locked` (opacity .55) | `meter` (`ring`, size sm) + action → **NEW: `progressRingButton`** |
| `app-dashboard` | the authenticated app shell (nav bar, side rail, router outlet) — owned by the navigation group | – | – | `siteHeader` |

## Flows

### F1 Open the dashboard and change scope
```mermaid
flowchart TD
  A[Click Dashboard / sign in as SA] --> B{has VIEW_DASHBOARD or SUPER_ADMIN?}
  B -- no --> R[redirect to landing route<br/>RC: /dashboard/visits · MA/HP: /dashboard/service-instances]
  B -- yes --> C[period = Year, anchor = clinic today<br/>tab = Home]
  C --> D[debounce 300 ms → GET /multi-dashboard/data?tab=home&period=year…]
  D --> E[full-screen overlay 'Loading Executive Dashboard']
  E --> F{response}
  F -- ok --> G[render cards, charts, lists<br/>warning toast if habitual no-show patients]
  F -- error --> H[console only; cards keep zeros]
  G --> I{user changes}
  I -- period pill / arrows --> D
  I -- tab Payments / Detailed time --> D
  I -- tab AI Usage (SA) --> J[GET /ai-models/analytics/report?from&to&granularity]
  I -- clinic picker --> D
```

### F2 Drill-downs on Home
```mermaid
flowchart LR
  T[Timing card] -- View details --> TD[Timing details dialog<br/>default tab = Out of Range if any]
  TD -- tab In/Out --> TD
  S[Sign Time by Provider row] --> Q{All clinics selected?}
  Q -- yes --> W[toast 'Select a clinic to view provider KPI data.']
  Q -- no --> K[GET /soap-note/supervising-kpi/:providerUserId] --> KD[Provider KPI Details dialog]
  N[No-show patient row] --> NP[patient selected: chart = patient trend,<br/>tiles = patient totals, inline history]
  NP -- Clear patient filter --> NA[all patients]
```

### F3 Habitual no-show flagging (client-side state)
```mermaid
stateDiagram-v2
  [*] --> AllPatients
  AllPatients --> PatientSelected: click patient row
  PatientSelected --> AllPatients: "Clear patient filter" / data reload without that patient
  AllPatients --> AllPatients: search text (filters list) / threshold change (re-flag, toast)
  PatientSelected --> PatientSelected: threshold change
  note right of AllPatients
    flagged = noShowCount >= threshold (1,2,3,4,5,10; default 3)
    toast "{n} habitual no-show patients need follow-up." when the flagged set changes
  end note
```

### F4 Generate a report (Reports module; observed up to the dialog, rest from code)
```mermaid
flowchart TD
  L[Reports list] --> G{readOnly or no REPORT_GENERATE_* ?}
  G -- yes --> X[Generate report button disabled]
  G -- no --> D[Generate report dialog<br/>type = first allowed · period = this Month]
  D --> V{period valid?<br/>Custom needs From ≤ To}
  V -- no --> Dd[Generate disabled]
  V -- yes --> P[POST /generated-reports/generate<br/>reportType, reportPeriod, periodStartDateInt, periodEndDateInt]
  D -- Cancel / × / Esc --> L
  P --> O[overlay 'Generating report…']
  O --> R{response}
  R -- error --> E[toast message or 'Failed to generate report']
  R -- ok with pdfUrl --> S1[toast 'Report generated successfully'<br/>list → page 1, PDF opens in new tab]
  R -- ok without pdfUrl --> S2[toast success + warning 'Report saved, but the PDF could not be generated…']
```

### F5 Generated report lifecycle (as visible in the list)
```mermaid
stateDiagram-v2
  [*] --> Requested: Generate (POST)
  Requested --> SavedWithPdf: server rendered PDF (PDF = "Available")
  Requested --> SavedNoPdf: report server unavailable (PDF = "Unavailable")
  Requested --> Failed: error toast, no row
  SavedWithPdf --> SavedWithPdf: Download PDF / Download Excel (Appointment Status only)
  note right of SavedNoPdf: no retry/regenerate action exists in the UI
```

### F6 Visit-note workflow states (as measured by Bottleneck, Detailed time and the State Transitions table)
```mermaid
stateDiagram-v2
  [*] --> CheckIn: appointment checked in (Check-In)
  CheckIn --> PreconsultInterview: MA starts pre-consult
  CheckIn --> ConsultInterview: no pre-consult
  PreconsultInterview --> PreconsultEdit
  PreconsultEdit --> PreconsultComplete
  PreconsultComplete --> ConsultInterview: provider starts consult
  ConsultInterview --> ConsultEditSOA: (Visit Note Editable)
  ConsultInterview --> ConsultEditSOAP: (Visit Note Generation)
  ConsultInterview --> MultiLLMAssessment
  ConsultEditSOA --> ConsultEditSOAP
  ConsultEditSOAP --> PlanFinalized
  PlanFinalized --> ConsultComplete
  ConsultEditSOAP --> ConsultComplete
  ConsultComplete --> Signed: provider signs
  Signed --> Closed
  ConsultInterview --> Cancelled
  PreconsultInterview --> Cancelled
  Closed --> [*]
```
Edges observed in the Bottleneck data (13 stage keys); the Multi-LLM and Cancelled edges are *(inferred)* from the
state enum. Who triggers: check-in = front desk, pre-consult = MA, consult/edit/finalize/complete = provider,
sign = provider, close = approval on Visit Note Approval (note approver role) or automatically on signing when the provider may approve own notes *(from permission descriptions)*. Labels used in the UI for these states differ by screen: State Transitions table (`Start`, `Pre-Consult
(Interview)`, `Pre-Consult (Editable)`, `Pre-Consult (Complete)`, `Visit Note (Interview)`, `Visit Note (Multi-LLM
Assessment)`, `Visit Note (Editable)`, `Visit Note (Generation)`, `Visit Note (Plan Finalized)`, `Completed`,
`Cancelled`, `Closed`), Detailed time hover card (`Started`, `Pre-consult interview`, …, `Editing S/O/A`,
`Editing SOAP`, `Plan finalized`, `Complete`), Bottleneck (`Preconsult Edit`, `Consult Edit Soa` …). One
vocabulary is needed.

### F7 Audit investigation
```mermaid
flowchart TD
  S[Settings › Audit Logs] --> T[Trace Logs table<br/>filter Action/Module/Status/Actor · search · Detail Level 1-3]
  T -- row click --> DL[Detailed Logs panel<br/>GET /audit-traces/:id/logs]
  DL -- View Details --> DD[Audit log detail dialog<br/>diff or JSON]
  DL -- Copy Record ID --> C[clipboard + snackbar]
  S --> Q[Query Engine tab] --> QR[Run Query → GET /audit-traces/logs/search]
  QR -- View Trace Logs --> DL
  QR -- View Details --> DD
```

### F8 AI Usage exploration (SA)
```mermaid
flowchart LR
  P[Header period] --> W[window from/to, granularity] --> R[GET /ai-models/analytics/report]
  R --> D[Detail: hero → pick workflow scope → Total / Per unit → icicle, treemap, models, operation tree, clinics]
  R --> PR[Pricing: size preset / custom tokens → per-call cost by model + list prices]
  W --> E[Per record: pick record kind → GET /ai-models/analytics/entities → bar per record → click → breakdown tree]
```

## Entities
All read-only aggregates unless noted. Types: `int`, `num`, `ms` (integer milliseconds), `usd` (decimal dollars),
`date-int` (YYYYMMDD integer), `iso` (ISO-8601 timestamp), `uuid`.

### DashboardRequest (query)
| field | type | required | values |
|---|---|---|---|
| tab | enum | yes | `home`, `payments`, `soap-time` |
| period | enum | yes | `day`, `week`, `month`, `year` (always `month` for soap-time) |
| year / month / week / day | int | yes | month 1–12, week 1–5 (week of month), day 1–31 |
| doctorId / patientId | uuid | soap-time only | filters |
| header `x-clinic-id` | uuid | no | absent = All clinics |

### AppointmentGoal / RevenueGoal
| field | type | notes |
|---|---|---|
| fulfilledCount · targetCount · fulfillmentPercent | int · int · num | Completed + Closed appointments vs target |
| collectedAmount · targetAmount · revenuePercent | usd · usd · num | revenue variant |
| targetPeriodLabel | string | "this year", "this week", … |
| trend / collectionsTrend | [{label, count}] / [{label, amount}] | 12 months or days |

### TimingCard (`patientWait`, `timeWithMa`, `timeWithProvider`, `totalVisitDuration`)
| field | type | notes |
|---|---|---|
| averageMs | ms | mean over rows |
| sampleCount · inRangeCount · outOfRangeCount | int | |
| threshold | {expectedMinMinutes, expectedMaxMinutes, tooShortMinutes (nullable), tooLongMinutes} | observed 0–15 / 5–20 / 10–20 / 40–60 |
| preConsultWaitAverageMs · consultWaitAverageMs | ms | patientWait only |
| rows[] | {patientName, maName? / providerName?, durationMs, breakdown[{label, durationMs}], status} | status enum `inRange`, `tooShort`, `tooLong` |

### NoShowTracking
| field | type | notes |
|---|---|---|
| totals | {completed, noShow, cancelled, rescheduled, totalAppointments, *Percent} | percents 2 dp |
| trend[] | {label, completed, noShow, cancelled, rescheduled} | |
| patients[] | {patientId uuid, patientName, noShowCount, noShowPercent, totalAppointments, totals, trend[], history[{date iso, status, rescheduled bool}]} | history status enum observed: `Scheduled`, `No-Show`, `Completed`, `Cancelled`, `Closed`, `Rescheduled` |

### NewPatientsCard · SigningBottleneck · ProviderTimes
| entity | fields |
|---|---|
| NewPatientsCard | totalUniqueActive int, trend[{label, count}] |
| SigningStage | key "FROM->TO", fromState (Check-in or SOAPNOTE_* or SIGNED), toState, averageMs ms, sampleCount int, isBottleneck bool |
| SigningBottleneck | stages[SigningStage], totalVisitToSignedMinutes num, totalVisitToSignedSampleCount int |
| ProviderVisitTime | providerName, notesCount int, averageVisitTimeMs ms |
| ProviderSignTime | providerUserId uuid, providerName, notesCount int, averageSigningTimeMs ms |
| SupervisingKpi | averageSigningTimeFormatted{days,hours,minutes,seconds}, totalSoapNotes int, soapNotesWithData int, pendingSoapNotes{unsignedCount}, inProgressSoapNotes{inProgressCount} |

### PaymentsDashboard
| entity | fields |
|---|---|
| BillingSummary | billedAmount, collectedAmount, pendingAmount (usd), collectionRate num (%), averageBilledAmount, averageCollectedAmount (usd), appointmentCount int |
| PaymentTypeDistribution | selfPayAmount, copayAmount, insuranceAmount, deductibleAmount (usd) — payer categories enum: Self Pay, Copay, Insurance, Deductible |

### SoapTimeBreakdown (Detailed Appointment Time Analysis)
| entity | fields |
|---|---|
| TimedNote | soapNoteId uuid, label ("1 Oct"), patientName, providerName, serviceName, serviceNumber int, encounterNumber int, soapNoteState enum, occurredAt date "YYYY-MM-DD", visitDateInt date-int, interview{preConsultMs, consultMs, totalMs, recorded bool}, transition{preConsultMs, consultMs, totalMs, openState bool}, stageDurations[{key, fromState, toState, ms, counted bool}] (transition notes only) |
| TransitionStage | key "FROM->TO", fromState (`Check-in` or a visit-note state), toState (visit-note state or `SIGNED`) |
| Totals | interview{preConsultMs, consultMs, totalMs, noteCount, averageMs}, transition{same}; notesWithoutInterviewTiming, notesWithOpenState, notesInRange int; year, month |

### GeneratedReport (writable via generate only)
| field | type | required | enum / notes |
|---|---|---|---|
| reportName | string | server | e.g. type + period |
| reportType | enum | yes | `CDS_REPORT`, `APPOINTMENT_STATUS_REPORT`, `PATIENT_LEAD_SOURCE_REPORT`, `PAYMENT_RECONCILIATION_REPORT` |
| reportPeriod | enum | yes | `DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY`, `CUSTOM` |
| periodStartDateInt · periodEndDateInt | date-int | yes | start ≤ end |
| periodLabel | string | server | shown as "Period (date range)" |
| createdAt | iso | server | "Generated on" |
| generatedByName | string | server | relation → staff user |
| pdfUrl | string | nullable | file key for `/reports/get-file` |
| excelUrl | string | nullable | Appointment Status only |
| clinic | relation | implicit | `x-clinic-id` of the request *(inferred)* |

### SoapNoteStateTransition
| field | type | notes |
|---|---|---|
| soapNoteId | uuid | relation → visit note (soapNoteNumber int, patient, appointment.serviceInstance.serviceNumber) |
| state | enum | `SOAPNOTE_START`, `SOAPNOTE_PRECONSULT_INTERVIEW`, `SOAPNOTE_PRECONSULT_EDIT`, `SOAPNOTE_PRECONSULT_COMPLETE`, `SOAPNOTE_CONSULT_INTERVIEW`, `SOAPNOTE_CONSULT_MULTI_LLM_ASSESSMENT`, `SOAPNOTE_CONSULT_EDIT_SOA`, `SOAPNOTE_CONSULT_EDIT_SOAP`, `SOAPNOTE_CONSULT_PLAN_FINALIZED`, `SOAPNOTE_CONSULT_COMPLETE`, `SOAPNOTE_CANCELLED`, `SOAPNOTE_CLOSED` |
| transitionTimestamp | iso | first time reached is what the table shows |

### AuditTrace · AuditLog
| entity | field | type | enum |
|---|---|---|---|
| AuditTrace | id | uuid | |
| | module | enum | `AUTH`, `SCHEDULING`, `BILLING`, `PATIENT`, `ADMIN`, `SYSTEM`, `SOAP_NOTE`, `ENCOUNTER` |
| | action | enum (566) | verbs: VIEW 124, LIST 88, UPDATE 84, CREATE 68, DELETE 44, GET 22, REORDER 20, GENERATE 13, BULK 12, SOFT(-DELETE) 9, SEARCH 8, SEND 8, CHECK 6, RESEND 6, START 4, SAVE 4, …, e.g. `VIEW_PATIENT`, `UPDATE_SOAP_NOTE`, `VIEW_SUPERVISING_KPI`, `VIEW_REPORT` |
| | status | enum | `SUCCESS`, `FAILURE` |
| | actorType | enum | `USER`, `AI`, `SYSTEM`, `GUEST` |
| | userId · userName · ipAddress · userAgent · tenantHost · durationMs · createdAt | | |
| AuditLog | sequence int · model string · operation enum (`CREATE`, `UPDATE`, `DELETE`, `READ`) · recordId · newValue (JSON or `{field:{before,after}}` diff) · traceId (+ trace* fields in search results) | | |
| query | verbose_level | int | 1 Verbose, 2 Standard, 3 Mutations Only |

### AI usage (SA)
| entity | fields |
|---|---|
| AiUsageReport (observed) | from, to, granularity; periods[{key, label, **partial** bool, metrics, entityCount}] (year view had only Aug–Oct: logging started in August); totals & previousTotals {calls, successes, failures, failureRate, inputTokens, outputTokens, totalTokens, cachedInputTokens, reportedCalls, costUsd, unpricedCalls, awsCostUsd, transcriptionSeconds, awsStreams}; kpis[5 × {id, label, value (preformatted string), note, changePercent (null for the year), goodWhen, series[]}]; workflows[7 × {path, label, entityType, unit, entities, metrics, tokensPerEntity, callsPerEntity, costPerEntity, entitySeries[], callSeries[], tokenSeries[], costSeries[]}]; operations[tree: {key, label, path, depth, metrics, entityCount, ownCalls, models[{aiModelId, alias, provider, calls, totalTokens, inputTokens, outputTokens, costUsd, unpricedCalls}], trend[], previousCalls, changePercent, children[]}]; models[17 × {aiModelId, alias, provider, providerModelName, config{thinkingMode, thinkingBudget}, capabilities[], retired bool, metrics, sharePercent, costSharePercent, callSeries[], costSeries[]}]; clinics[17 × {clinicId, label, metrics, entityCount, costSharePercent, costSeries[], callSeries[]}] |
| AiEntityCosts | label, unit, totals{costUsd, awsCostUsd, transcriptionSeconds, awsCalls, records, averageCostUsd, unattributedCostUsd, unattributedCalls, calls, inputTokens, outputTokens}, rows[{label, costUsd, aiCostUsd, awsCostUsd, calls, inputTokens, cachedInputTokens, outputTokens, transcriptionSeconds, awsCalls, unpricedAwsCalls, occurredOn, context{heading, patientName, patientId, detail, providerName, serviceName, serviceNumber, title, encounterNumber, orderNoteNumber, letterNumber, visitDate, testPatient, inactivePatient}, operations[{path, calls, inputTokens, outputTokens, costUsd}]}] |
| AiModelPrice | aiModelId, alias, provider, inputPerMillion, outputPerMillion, cachedInputPerMillion (all nullable → "not priced yet"), effectiveFrom, source — 62 rows observed |
| AiAnalyticsSummary / RecentCall / Filters | see §9 |

## Reusable elements
Generic (not clinic-specific). Mapped against the kit's `chart` (columns/area/line over time, tooltips, period
total + change, accessible table) and `meter` (bar/segmented/ring, target, tones). Where the kit element covers the
need it is extended; otherwise a NEW element is proposed.

### `chart` (kit) — extensions this module needs
- **Used for:** goal trend columns (§2.1, §3.1), no-show lines (§2.4), cumulative new patients (§2.5), stacked
  per-visit time (§4), AI spend area (§5.1), stacked-by-clinic columns, per-record cost columns, pricing bars,
  AI Model Analysis charts (§9).
- **Props to add:** `series: [{ field|metric, label, tone, dashed?, hidden? }]` (multi-series, not one field);
  `stacked: true | "100%"`; `orientation: "horizontal"`; `cumulative: true`; `variant` + `donut` / `pie` /
  `treemap` (or separate elements, below); `markers: { when: "value >= threshold", tone }` (threshold breach
  points); `legend: "toggle"` (click to hide series, `aria-pressed`); `scroll: "x"` + `virtualize` for >80
  categories; `hoverCard` slot (template rendered on hover/focus instead of the default tooltip); `onSelect`
  (bar click → drill); `partial: "last"` (hatch the current, incomplete period, as the AI definitions demand);
  `format: money | number | duration | percent`; `yTitle`.
- **States:** loading skeleton (no layout shift), empty with message ("No collected payment amounts for this
  period"), single-point ("only one day in this window — nothing to plot"), error.
- **a11y:** figure + caption, visually hidden data table (essential for the multi-series and stacked cases),
  arrow-key navigation across categories announcing every series value, legend toggles as buttons.
- **Reuse:** every dashboard, RPM trends, vitals trends, AI analytics, billing.

### `meter` (kit) — uses
- Goal progress with target (§2.1/3.1: `variant: bar`, `target`, `format: number|money`), collection rate (§3.2:
  `percent`, tone by threshold), in-range/out-of-range split (§2.2: needs a **two-value split** mode —
  `segments: [{value, tone}]`), share bars in tables (AI tables, AI Model Analysis "Share"), verification ring
  (§10: `ring`, `size: sm`, centre count/tick, clickable). Add: `segments[]` stacked mode, `label` positions,
  `onClick`.

### NEW `kpiCard`
- **Purpose:** one metric with context — the most repeated pattern in this module (timing cards, payment
  summary, KPI dialog, AI hero/KPIs, AI Model Analysis metric cards, PHR data cards, unused stats card).
- **Props:** `label`, `value` (+ `format`: number/money/duration/percent/unit), `unit`, `hint` (ⓘ tooltip with
  the metric definition), `delta` (→ `deltaBadge`), `target`/`threshold` (`{min,max}` → status), `status` (auto
  in/out of range or explicit tone), `split` (`[{label, value, tone}]` → counts + 2-tone `meter`), `sparkline`
  (series), `footer` rows, `action` (drill-down), `asOf` timestamp.
- **Variants:** `compact` (tile), `standard`, `hero` (big number + chart), `tinted` (category colour).
- **States:** loading skeleton, empty (`—`/N/A with reason), stale (dimmed while refetching), error.
- **a11y:** heading + `aria-describedby` for the definition; status conveyed in text, not only colour; whole card
  not a button unless it has a single action.
- **Reuse:** dashboards, billing summaries, RPM vitals, inventory overview, AI usage.

### NEW `statTile`
- Small tinted tile: label, count, ratio caption (`n/total = p%`), tone, optional dot; used in groups (no-show
  summary, payer mix, AI totals). Could be the `compact` variant of `kpiCard`.

### NEW `deltaBadge`
- `▲ 12%` / `▼ 8%` / `–` with `goodWhen: up|down|neutral` deciding green/red; `vs` label ("vs previous
  period"); screen-reader text "up 12 percent versus previous month, which is bad". Reuse: every KPI.

### NEW `periodPicker`
- **Purpose:** one period control for the whole product (replaces the two incompatible pickers).
- **Props:** `granularities` (`day|week|month|quarter|year|custom`), `value` ({granularity, anchor} or
  {from,to}), `weekStart` (locale), `min`/`max`, `presets` (Today, This week, Last 30 days, Year to date, 7/30/90
  days, 1 year), `compare` (previous period / same period last year), `timezone` (clinic), URL sync.
- **Variants:** `segmented` (header), `compact` (single button + popover), `monthOnly` (stepper as in §4).
- **Behaviour:** ‹ › step by the granularity; label formats by locale; custom range via `calendar mode: range`;
  emits `{from, to, granularity}`; disabled while the consumer is loading (or better: keeps working and cancels
  the in-flight request).
- **a11y:** `role=group` with name, arrows have names ("Previous month"), live region announces the new range.
- **Reuse:** dashboards, reports, audit query, AI analytics, schedule views, billing.

### NEW `goalTracker` (composite)
- `kpiCard` (value, target, % of target) + `meter` with target tick + `chart` columns of the trend; honest
  "pace" (expected-by-today marker) instead of plain %. Reuse: appointment, revenue, any quota.

### NEW `drilldownDialog`
- Dialog with title, segmented filter with counts (In Range / Out of Range …), summary %, and a `dataTable`
  (search, sort, pagination, export, row link). Reuse: every KPI's "View details".

### NEW `rankedList`
- Ranked entities with name, meta line, value (formatted), optional inline bar, optional rank badge, click to
  drill, max height with scroll, "show all". Reuse: provider leaderboards, top patients, top models/operations.

### NEW `stageDurationList` (funnel/flow)
- Ordered workflow stages `From → To`, average duration, sample size, bar proportional to duration, alert tone
  with explicit rule ("> 2× median"), total row. Reuse: visit-note workflow, order/lab turnaround, claim
  lifecycle.

### NEW `stateTimeline`
- Per record: the states it passed with timestamps and the time spent between them (alternative to a 15-column
  timestamp table). Reuse: visit notes, orders, specimens, claims, appointments.

### NEW `hoverCard`
- Rich, pointer/focus-following card for chart points: heading, chips, key/value `facts`, totals, hint; flips at
  viewport edges; keyboard-reachable through the chart's focused point. Reuse: all charts with per-record bars.

### NEW `icicle` and `treeTable`
- `icicle`: hierarchical share bars, one row per level, tile width = share, colour inherited from the parent,
  "direct" remainder tiles, keyboard focus + tooltip. `treeTable`: expandable rows (`aria-expanded`), indented
  labels, numeric columns, inline share bar, per-unit/total toggle. Reuse: cost breakdowns, inventory
  categories, permission trees.

### NEW `donutChart` / `treemapChart`
- Categorical share with centre total and a legend with value + %; treemap for many leaves sized by value.
  (Could be `chart` variants `donut` and `treemap`.) Reuse: payer mix, provider share, clinic share.

### NEW `loadingOverlay` (prefer skeletons)
- Modal busy layer with title/message for long, blocking operations (report generation); for dashboards use
  per-card skeletons and keep stale values visible.

### NEW `progressOverlay`
- Long-running AI task progress: steps/status messages, honest progress (indeterminate unless the server reports
  progress), elapsed/remaining time, Cancel, completion state. Reuse: visit-note AI steps, report generation,
  imports.

### NEW `diffViewer` and `jsonViewer`
- `diffViewer`: list of changed fields with ADDED / REMOVED / CHANGED badges and `before → after`; "No
  differences". `jsonViewer`: collapsible, copyable pretty JSON. Reuse: audit logs, record history, integration
  logs.

### NEW `masterDetail`
- A table whose selected row opens a detail pane beside it (split view on desktop, sheet on phone) with its own
  table/actions and a close button. Reuse: audit traces → logs, inbox, fax queue.

### NEW `rowActionsMenu`
- Row ⋮ / right-click / long-press menu whose items are conditional (Download PDF only when available) and
  show *why* an item is unavailable instead of hiding it. Reuse: every `dataTable`.

### NEW `rangeChips`
- Small chip group of quick ranges (24h · 48h · 7d · 30d · 90d) with an auto-pick of the smallest range that
  contains data. Reuse: RPM, vitals, device readings (or a `periodPicker` presets variant).

### Kit elements used as-is
`pageHeader` (dashboard banner with actions; Reports hero with meta line), `tabs` (segmented dashboard tabs,
pills for AI sub-tabs, underline in dialogs; add counts), `dialog`, `dataTable` (reports, state transitions,
audit), `pagination`, `filters` (audit query, AI Model Analysis filters, no-show threshold), `field`
(selects/dates), `combobox` (provider/patient pickers, report type), `calendar` (`range` for custom periods),
`status` (In Range/Out of Range, SUCCESS/FAILURE, CREATE/UPDATE/DELETE, PDF Available), `facts` (totals rows),
`emptyState`, `searchBar` (simple), `avatar` (not needed here).

## Open questions
1. **Where are the goals and thresholds configured?** Appointment goal, revenue goal and the four timing
   thresholds come from the server; no screen in this group edits them (possibly clinic settings or seed data).
   The new product needs an explicit "Targets & thresholds" settings screen.
2. **What makes a stage a "bottleneck"?** `isBottleneck` is computed server-side; every stage was flagged in the
   observed data, so the rule could not be inferred.
3. **Report contents:** the PDF/Excel layouts of the four report types (CDS, Appointment Status, Patient Lead
   Source, Payment Reconciliation) were not opened (files may hold patient data) and no report was generated; the
   columns inside each report are unknown. What "CDS" stands for here (clinical decision support?) is not stated
   in the UI.
4. **AI Usage › Per record** could not be opened in the guarded browser (the tab label contains "record", which
   the guard swallows); documented from code only.
5. **Server-side permissions:** observed — `/multi-dashboard/data` 200 for RC and MA (numbers slightly lower than
   SA's, probably test patients excluded); `/soap-note-state-transition` and `/audit-traces` 200 for RC and HP (no
   server-side restriction); `/soap-note/supervising-kpi` 200 for RC. Not tested: `/generated-reports` for non-SA
   (the UI redirects before calling it) and `/ai-models/analytics/*` for non-SA (the definitions text says the
   endpoint is Super-Admin-only).
6. **"Payments" figures definitions:** what counts as "billed" (invoice items? service charges?) and how
   copay/deductible are separated from insurance payments is server logic.
7. **Week semantics** differ: the dashboard uses week-of-month (W1–W5), Reports uses Sunday–Saturday weeks — which
   one the business expects is unknown.
8. The hidden AI definitions text says the report is tenant-wide, but the UI sends the selected clinic as
   `clinicIds` and the observed numbers are consistent with the filter being honoured (hero $163 ≈ the selected
   clinic's 58.7 % slice of the tenant donut) — only the Clinics section ignores it. Whether all-clinic totals are
   ever shown to non-SA users is untested.
9. **Environment noise:** the shared dev back end was slow (≈60 s per dashboard fetch) and briefly returned 502
   for every API during this exploration; some error states above (raw 502 HTML in an "Error" dialog, "Failed to
   load reports" toast) were observed because of that. Real-world latency of the dashboard is unknown.
