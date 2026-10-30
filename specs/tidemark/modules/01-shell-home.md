# Module 01 — Shell & Home

> Part of the TIDEMARK spec. Written from the reference app's source (web `apps/web/src`, API `apps/api/src/modules`)
> and a look-only exploration of the running app. Markers: *observed* = seen in the exploration (pages JSON,
> interaction text, screenshots); *(from code)* = read in source; *(inferred)* = a deduction. No real data is
> reproduced: people are invented (Maya, Omar), formats are described instead of copied.

## Purpose & users

The shell is everything around a page: signing in, the forced first password, the sidebar and top bar, the user
menu, theme, the notifications bell, the global `C` (create work item) hotkey, the 404 page, the error boundary and
loading states. Home (`/home`) is where every sign-in lands: a person's own board, not a menu.

| Role | What they get |
|---|---|
| `EMPLOYEE` | Three modules in the reference app (delivery, managing work, attendance), with the admin-only pages dropped per item. Home shows their own week, their own work, and the organisation's Risks / Blocked / Overdue tables (everyone sees these) *(from code)*. |
| `ADMIN` | All four modules (adds the Admin back office). Same Home. In the bell an admin can read another person's notifications *(from code)*. |
| No Employee row | An admin login with no Employee behind it: Home shows "No time log for this account." and "No work assigned to this account." instead of the week and work cards *(from code)*. |

Roles are just two, `ADMIN` and `EMPLOYEE`, a single enum on `User.role` *(from code)*. The client checks are UX
only; every API route sits behind a JWT guard, and admin routes also behind a roles guard.

---

## Screens

### 1. Sign in — `/login`

- **Role:** public. A signed-in visitor with a live token is sent straight to `/home`; an expired token is cleared
  first *(from code)*.
- **Layout** *(from code)*: full-bleed split screen with no card. Left half (only at ≥ `lg`): a flat grey panel
  holding a decorative illustration, separated by one hairline. Right half: white, a centred 384px column with the
  app icon (44px), the product name as H1 (28px, semibold), the subtitle "Sign in to continue", an error alert slot,
  then the form. One quiet "rise" entrance animation on load.
- **Fields:**

| Field | Control | Placeholder | Validation (client, zod) | Server (DTO) |
|---|---|---|---|---|
| Email | `input type=email`, 36px | a company address like `name@company.example` | "Invalid email address" | `@IsEmail` |
| Password | password input with an eye / eye-off reveal button inside the right edge | "Enter your password" | "Password is required" | `@IsString @MinLength(1)` |

- **Actions:** "Sign In" (full width, large; spinner and disabled while submitting).
- **Demo block** *(from code)*: only when `NEXT_PUBLIC_DEMO_MODE=true` — a "Demo accounts" divider with two outline
  buttons ("Admin", "Employee") that fill both fields and submit, and a line printing the shared demo password.
  Off by default (it was a security finding: it once pointed at real accounts).
- **States:** loading spinner on a muted page while the stored session hydrates; destructive alert with the server
  message, falling back to "Invalid email or password"; submit spinner.
- **Flow:** on success the client stores `{user, accessToken, expiresAt}` and goes to `/change-password` if
  `user.mustChangePassword`, else `/home`.
- **Endpoint:** `POST /apis/v1/auth/login` (public) → `{ user: SessionUser, accessToken, expiresAt }`.
  `401 "Invalid email or password"` for an unknown email, a wrong password **or an inactive user** (one message for
  all three, so accounts can't be probed) *(from code)*.
- No "forgot password", no remember-me, no self sign-up, no SSO *(from code: deliberately removed)*.

### 2. Set a new password — `/change-password`

- **Role:** any signed-in user whose `mustChangePassword` is true. Not signed in → `/login`; flag already false →
  `/home` *(from code)*.
- **Why:** every account starts with a temporary password (accounts created by an admin get a random 16-character
  password shown once; migrated accounts got a shared temporary one). `User.mustChangePassword` defaults to `true` and
  is only cleared by this page *(from code + design doc)*.
- **Layout:** the same split screen as Sign in. H1 "Set a new password"; subtitle "You signed in with a temporary
  password — set a real one to continue." **No cancel, no skip, no sign-out link** on the page.
- **Fields:**

| Field | Placeholder | Validation |
|---|---|---|
| New password (with reveal toggle that also reveals the confirm field) | "At least 8 characters" | "Must be at least 8 characters" |
| Confirm new password | "Re-enter your new password" | min 8; "Passwords do not match" (on the confirm field) |

- **Action:** "Continue" → on success the session user is replaced (flag now false) and the app goes to `/home`.
  Error alert falls back to "Could not change password".
- **Endpoint:** `POST /apis/v1/auth/change-password` (JWT) body `{newPassword, confirmNewPassword}`, both
  `@MinLength(8)`; mismatch → `400 "Passwords do not match"`; effect: bcrypt hash (cost 10), `mustChangePassword =
  false`; returns `{ user }`.
- **Enforcement:** the client `AuthGuard` redirects every protected route to `/change-password` while the flag is
  set. The **API does not** enforce it — other endpoints still answer a temp-password token (documented gap)
  *(from code + design doc)*. The current password is not asked for. There is no self-service "change my password"
  anywhere else in the app.

### 3. Root `/` and session handling

- `/` shows a spinner, then: authenticated + expired → clear + `/login`; authenticated → `/home`; else `/login`.
- **Session model** *(from code)*: a bearer JWT (`{sub, role, employeeId}`) returned in the body, persisted by the
  client in `localStorage` (store `auth-storage` plus a raw `authToken` key). Lifetime from `JWT_EXPIRES_IN`
  (default 7 days); the client compares `expiresAt` itself. **No refresh token, no rotation.** Any `401` from the API
  hard-redirects to `/login` with "Session expired". `POST /auth/logout` is a stateless 204 (nothing is revoked).
- **`GET /apis/v1/auth/me`** (JWT) → `{ user, quality: {invalidCount, missingCount}, lock: null | {locked,
  message, streak, missingDays[], thresholdDays, lockedSince} }`. Cached 5 minutes; polled every 60s **only while
  locked** so an admin unlock is seen promptly. `quality` feeds the sidebar badge; `lock` feeds the lock screen
  (Module 04). For an admin, `lock` is always null and `quality` is roster-wide.
- **SessionUser** fields: `id` (User), `employeeId` (Employee, nullable), `email`, `firstName`, `lastName`,
  `fullName` (from the employee name, else the email), `avatar` (photo path), `roles: [role]`, `timezone`
  (employee's, default `UTC`), `mustChangePassword`.

### 4. App shell (every module page, `app/(dashboard)`)

**Layout** *(from code + observed)*: a left sidebar (collapsible to an icon rail; a sheet on mobile) beside an inset
column holding a 40px top bar and the scrolling `main`. The sidebar header and top bar are both 40px so their
bottom hairlines read as one line. The whole shell is inside `AuthGuard`; `main` content is inside an
`ErrorBoundary`.

#### 4a. Sidebar

- **Header = module switcher:** the current module's icon + name (ink, semibold) + up/down chevron. Click → a menu
  titled "Switch module" listing the modules the viewer may see (icon, name, check on the current one), a separator,
  then "Home". Pages outside every module (`/settings`, `/ask`) show "All modules" and a grid icon.
- **Body = the current module's pages only** (one nav level at a time). Rows are 32px, 13px text, icon + label.
  Active row: a deeper wash of the selection colour, semibold ink label, coloured icon; no accent bar. Hover: pale
  wash. Collapsed: icons with tooltips.
- **Count badge:** only "Data Quality" carries one — a red pill with `invalidCount + missingCount` from `/auth/me`,
  hidden at 0 and in the icon rail *(observed: a four-digit count on the admin view)*.
- **Fallback list:** on a page outside any module the body lists the modules themselves, each linking to its landing
  page, so the sidebar is never empty.
- **Foot "More" circle:** a module can put pages behind an outline gear button at the foot; it opens a menu on hover
  (150ms close delay), click, Enter, Space or ArrowDown; the label "More" and a check on the active page. No module
  uses `more` today (one page is `hidden`: reachable only by links) *(from code)*.
- **Module resolution:** longest path match wins; a page listed in two modules keeps whichever module you came from
  *(from code)*. Collapsing does not persist across navigations (known, accepted).
- **Modules and pages** *(from code, `nav.config.ts`)*:

| Module | Lands on | Pages (A = admin only) |
|---|---|---|
| Delivery | Gantt | Gantt chart, Work items, Time log; My items (hidden) |
| Managing work | Backlog maturation (A); an employee lands on their first visible page | Resource utilization v2 (A), Resource utilization (A), Backlog maturation (A), Sprint planning (A), Daily progress, Work items, Projects (A), Backlog, Board |
| Attendance | Dashboard (ledger) | Dashboard, Attendance, Calendar, Presence matrix (A), Data quality (badge) |
| Admin (A) | Employees | Employees, Expertise, Attendance lock, Paid hours, Analytics, Reports, Time-log import, Import work items, AI plans, coding-assistant usage, Deleted items |

  Routes `/dashboard` (legacy), `/leaves`, `/summaries`, `/pulse`, `/work-distribution` exist but are unlisted —
  reachable by URL only. Ask (`/ask`) and Settings (`/settings`) belong to no module.

#### 4b. Top bar (40px)

Left → right *(from code + observed)*:

| Control | Behaviour |
|---|---|
| Sidebar trigger | Collapse / expand (shell only) |
| "Home" pill (outline, house icon in the accent) | Link to `/home`; hidden on Home itself |
| Breadcrumb slot | Only on pages that claim it: `Parent / Title` (e.g. Work items / an item's title, "Loading…" until known), the last segment `aria-current="page"` |
| Page slot | An empty portal a page can fill with its own controls |
| "Ask" (ghost, sparkle icon) | Link to `/ask` |
| "View as" role switcher | Demo mode only: re-logs in as the other demo account |
| hairline | — |
| Notifier (bell) | See 4d |
| Theme toggle | One press light ↔ dark (animated sun/moon switch, `title="Toggle theme"`); default theme light; `system` is no longer reachable from the UI |
| Avatar | User menu, see 4c |

#### 4c. User menu (avatar)

A 256px dropdown *(from code)*: the avatar (photo, else initials) with full name and email (truncated, email in a
tooltip); separator; a **live clock** row — clock icon, current time, and the short zone label (e.g. `GMT+5`), with
a tooltip "Times across the app are rendered in your timezone: <IANA zone>" (ticks every second while open); separator;
"Settings" → `/settings`; separator; "Sign out" (destructive) → `POST /auth/logout`, clear the store, `/login`.

The viewer's timezone is the **browser's** (`Intl…resolvedOptions().timeZone`); every time on every screen renders
in it (platform rule "TZ-3"). The employee's stored timezone is the origin zone stamped on records they write.

#### 4d. Notifications bell (entry only)

- **Bell button** (28px circle). Unread = 0: grey, "Notifications". Unread > 0: amber wash, a solid amber count
  badge (99+ cap) ringed in the bar colour, label "Notifications, N unread", and **beside it a warning strip**
  (≥ `md`): amber pill with a triangle icon "1 item requires your attention" / "N items require your attention"
  that pulses gently; both open the same panel *(from code)*.
- **Panel** (popover): title "Notifications" with an unread pill and "Mark all read"; for an admin a "Viewing"
  person picker (local to the panel); a segmented **Unread / All** switch (Unread default on every open); category
  pills **Everything · Blocked · Plan · Attendance · Other** with dots and unread counts; the list split into
  **Today · Yesterday · Last 7 days · Older**; each card has a coloured rail by category, a verdict line, facts and
  one action ("Open" an item in a dialog over the page, or "Time log" for unlogged days). Empty texts: "You're all
  caught up." / "No notifications yet." / "No unread blocked notifications." etc.
- **Categories** *(from code)*: Blocked (child blocked, epic blocked, blocked a long time + digest) · Plan (finishes
  later, missing plan + digest) · Attendance (attendance locked, attendance warning, days unlogged + digest) · Other
  (risk addressed to you, short-day report, mentioned you). Verdict labels include "Finishes later", "Blocked below
  you", "Epic blocked", "Blocked N days", "Missing plan", "N days unlogged", "Attendance locked", "Risk addressed to
  you", "Mentioned you", "Reported a short day", "Unassigned, blocked over a month".
- **Live:** one SSE stream per tab (`GET /notifications/stream`, reconnect after 3s) pushes the count and
  invalidates Home's board; the unread count also polls every 60s.

| Endpoint | Role | Notes |
|---|---|---|
| `GET /apis/v1/notifications/unread-count?employeeId` | any | `{employeeId, count, byKind}`; `employeeId` honoured for admins only, else the caller's own |
| `GET /apis/v1/notifications?employeeId&page&pageSize&unreadOnly&kinds` | any | `{employeeId, page, pageSize, total, unread, notifications[]}`; each `{id, kind, reason, previousEnd, newEnd, readAt, createdAt, actorName, payload, commentId, workItem{id, number, title, kind, state, projectId}}` |
| `POST /apis/v1/notifications/:id/read` · `POST /apis/v1/notifications/read-all` | any | 204 |
| `GET /apis/v1/notifications/stream?employeeId` | any | SSE |

A caller with no Employee row gets `403 "Not permitted"` *(from code)*. The full notification centre is a
TIDEMARK element (C8), specified in Module 13 (notifications & alerts); this module only owns the entry and the
Home card.

#### 4e. Global `C` hotkey — create a work item

*(from code)* Mounted once in both shells (module pages and Home), inside its own silent error boundary so a crash
costs the shortcut, not the app.

- **Fires when:** key `c` (case-insensitive, so Caps Lock works) with **no** Shift / Meta / Ctrl / Alt, not during
  IME composition, focus not in `INPUT` / `TEXTAREA` / `SELECT` / contenteditable, and no open `dialog`,
  `alertdialog`, `menu` or `listbox` on the page.
- **Opens** the shared work-item form dialog in create mode. A page's own "New" button dispatches the same window
  event so button and key open the same thing.
- **Preset by page:** Backlog maturation → kind Story with **no** sprint; Work items → the sprint in the page's
  filter; Board → an item at the board's level, project and sprint; elsewhere → no preset.
- **Default project:** the last project used (stored in `localStorage`) if it still exists.
- **Result:** toast "Work item created" or the error message as a toast.

#### 4f. Error boundary

Around each page body *(from code)*: a centred card with a red triangle disc, "This page hit an error", "The error
below stopped the page from rendering. Reloading usually clears it.", the error message in a muted code box, and
"Reload page" (outline) / "Try again" (resets the boundary). There is no `error.tsx` / `global-error.tsx` route file:
errors outside the boundaries are uncaught.

#### 4g. Loading

- Route transitions in module pages: a skeleton page (title + subtitle + action bars, then 5 skeleton cards; no stat
  row) *(from code)*.
- Guards and root: a centred spinner on a plain or muted page.
- Pages show their own skeletons and inline "Retry" errors (see Home).

#### 4h. Role gate

An admin-only page opened by an employee renders an empty state "Admins only — You don't have access to this page."
(`RoleGate`). `AuthGuard` with required roles that don't match redirects to `/ask` *(from code)*.

#### 4i. Recent views

Every module page opened is recorded in `localStorage` (a recent-views key: up to 16 pages, visit counts, 2s
de-duplication). Since the launcher redesign nothing on screen reads it except the sidebar's module resolution
*(from code)*.

### 5. Not found — any unknown URL

*observed + (from code)*: a page-wide faint "404" in huge blurred type behind the content; H1 "Page Not Found" (the
second half in the accent); "Oops! Looks like you've taken a wrong turn. The page you're looking for doesn't exist —
but don't worry, you can always head back home."; buttons "Go to Modules" (→ `/home`) and "Go Back" (history back).
Rendered outside the shell (no sidebar or top bar).

### 6. Home — `/home` (launcher route group)

- **Role:** every signed-in user. Uses the launcher shell: the same top bar without the sidebar trigger or the Home
  pill, and **no sidebar** *(from code + observed)*.
- **Layout** *(observed, desktop)*:
  1. **Header band** (48px, like every page): H1 greeting; right side: the long date and time ("Thursday
     YYYY/MM/DD · h:mm AM", hidden below `sm`), "Confirm today's log · N" (outline, only when N > 0, → Daily
     progress), and the page's one filled button "Log time" (→ Time log).
  2. **Module chips row:** one 34px pill per visible module (its icon white on a solid tile of the module's colour +
     name, border tinted by the module colour); at the far right "Hide panel" / "Show panel" (outline, panel icon)
     with a blue count of unread notifications while the rail is hidden or shown.
  3. **Board grid:** main column (fluid) + rail (320px, 360px at `2xl`), 12px gaps. Main: a row of three equal
     attention tables, then *My week*. Rail: *Activity*, as tall as the main column. Below both, full width: *My work*.
     Folding the rail animates its track to 0 (260ms) and fades the card; folded, the rail is `inert` and out of the
     tab order; below `lg` it stacks or disappears.
  4. Footer line: "Not sure where something lives?" + link "Ask the assistant".
- Every block rises once in reading order (60ms stagger; reduced motion respected). Each card: radius, hairline, no
  shadow, 16px padding, a 22px header (12.5px semibold name, anything on the right).
- **Greeting:** "Good morning" before 12:00, "Good afternoon" before 18:00, else "Good evening", in the viewer's
  timezone, + ", <first word of full name>". Clock ticks every minute.

#### 6a. Attention tables — Risks · Blocked · Overdue

Each is a card with a fixed **216px** scrolling body (sticky header, fade at the scroll edge), so the three stay
level. Header: the name + a solid count badge (number of rows shown, follows the Mine toggle); right: a **Mine**
toggle button (`aria-pressed`; shows "Mine · n" when the viewer owns n rows; hidden when the table is empty) and,
for Blocked and Overdue, "See all" (link to the full list, mine or everyone's depending on the toggle).

| Table | Tone | Columns (header 10px caps) | Row source | "See all" | Empty (title / note) |
|---|---|---|---|---|---|
| Risks | amber | RISK · AGE (right, "Nd", or —) · PROJECT (code) · WHO | `org.openRisks` + the viewer's addressed risks the capped list missed | — | "No open risks" / "Nothing flagged on any project." |
| Blocked | red | ITEM · WHY (truncated at 120px) · WHO | `org.blockedItems` + own blocked not in it; WHY = "N downstream" for a container with open descendants, else the blocked reason | Mine → My items `?preset=blocked`; else Work items `?preset=blocked` | "Nothing blocked" / "Every item anyone holds is moving." |
| Overdue | red | ITEM · LATE (right, red, "Nd") · WHO | `org.overdueItems` + own overdue not in it | `?preset=overdue` (mine / everyone) | "Nothing overdue" / "Every open item is inside its target end." |

- **WHO:** 18px initials disc with the full name in a tooltip; the viewer's own rows get a ring in the card's tone
  and full-ink titles (others 80% ink). Risks show the first addressee.
- **Mine on and empty:** "<Empty title> of yours" / "Switch off Mine to see everyone's."
- Row click (or the title link, the keyboard target) opens `/work-items/:id`; a risk opens its first linked item; a
  risk with no item is not clickable.
- Empty states use a hand-drawn sketch icon (shield, open lock, calendar), not a chrome icon.

#### 6b. My week

Card tone blue (attendance), header link "Time log". Seven columns Mon → Sun of the viewer-local week:

- Outer bar = attended minutes, height relative to `max(480, longest day)`; inner solid bar = logged ÷ attended.
  Today outlined. Future days and off days with nothing attended draw a dotted baseline. Tooltip per column: "<Day,
  date> — attended Xh Ym · logged Xh Ym".
- Legend: "Attended", "Logged", and in red "<Wkd>: attended, nothing logged" for the **first** past working day with
  attendance but zero logged *observed*.
- **Nothing attended all week:** hourglass sketch, "No hours this week yet", "<Monday> to <Thursday> had nothing
  recorded" (or "The week has not started") · link "Record your day", beside hatched ghost columns.
- No Employee row: "No time log for this account." Loading: 4 skeleton lines.
- Off day = `isWorkingDay === false`, or a weekend when the calendar has no row.

#### 6c. Activity (rail)

Tabs **Notifications** (with a blue unread pill) · **My activity**; "Mark all read" on the right while the
Notifications tab has unread rows.

- **Notifications:** the bell's own cards (same verdict, facts, action), first 6, then "and N more in the notifier"
  as plain text. A card's "Open" navigates to the item page here (not a dialog). Empty: inbox sketch, "Nothing has
  happened yet" / "What happens to your items lands here."
- **My activity:** the viewer's last 7 days, newest first, 6 shown: "#<number> <title>" and a tail "<Verb> <detail>
  · <ago>" where the verb is **Closed** (green; reached a complete state), **Moved** ("→ <state label>"), **Logged**
  ("2h 30m"), **Recorded** ("1 day · <note>"), **Commented** (first 80 chars). A deleted item has number 0 and no
  link. Empty: footprints sketch, "No activity in the last 7 days" / "What you close, move and log shows here."

#### 6d. My work

Full-width card, tone green, header link "My items" (→ `/my-items?preset=progress`). A grid table (36px rows):

| Column | Shows | Breakpoint |
|---|---|---|
| ID | `#number`, faint | always |
| Title | link, underline on hover | always |
| Status | **one** pill: "Due today / Due tomorrow / Due in Nd" (amber) if due within 4 days, else the Blocked badge if blocked, else the priority (`P<n>` + tier badge), else — | ≥ md |
| Progress | thin bar logged ÷ estimate (capped 100%), amber when over; — without an estimate | always |
| Logged | "Xh Ym of Yh", amber when over; the blocked reason for a blocked row; "Xh logged" without estimate | ≥ md |
| Target end | `YYYY/MM/DD`, red when past | ≥ xl |

Rows = the viewer's ACTIVE items + their blocked items not already there; order **blocked → due soon → rest**, then
by number. Shows 8, then "and N more" (→ My items). Empty: "Nothing in progress. Pick something up from the backlog"
(link). No Employee row: "No work assigned to this account."

#### 6e. Home states

| State | What shows |
|---|---|
| Board loading | Skeletons: three 280px cards, a 160px week card, the rail, a 216px work card |
| Board error | "The board could not load." + "Retry" |
| Board refresh | Polls every 60s with the previous data kept; the notification stream invalidates it on any push |
| Partial | Week / work / activity each show their own skeleton until their query settles |

#### 6f. Home endpoints

| Method + path | Role | Returns / use |
|---|---|---|
| `GET /apis/v1/me/attention` | any (JWT) | `{today, needsMe, org, done}` — one read for the board (see rules) |
| `GET /apis/v1/time-log/coverage?employeeId&from&to` | any; admins may pass another `employeeId` | `[{date, attendedMinutes, loggedMinutes, isWorkingDay, holidayLabel}]` for Mon–Sun |
| `GET /apis/v1/work-items/mine?state=ACTIVE` | any | the viewer's items (full work-item shape) |
| `GET /apis/v1/notifications` (+ read / read-all) | any | Activity tab |

---

## Business rules & computations

**Auth**
- Login matches the email exactly, requires `User.active`, compares bcrypt. Token claims `{sub: userId, role,
  employeeId}`; `expiresAt = now + JWT_EXPIRES_IN` (`\d+[smhd]`, unparseable → 7 days).
- Change password: `len ≥ 8` for both, equal, no other complexity rule; hash cost 10; clears the flag. Old tokens stay
  valid (no revocation).
- Forced change is enforced in the client only.

**Data-quality badge (`/auth/me`)** — computed in SQL on every session read:
- `invalidCount` = attendance records matching the "invalid" predicate (Module 04), all employees for an admin, own
  for an employee.
- `missingCount` = Σ over employees (active ones for an admin) of `max(0, expectedDays − presentDays)`, where
  `expectedDays` = calendar working days before today (UTC) and on/after the employee's join date, `presentDays` =
  distinct such dates with ≥ 1 attendance record.

**Attention board (`/me/attention`)** — nothing stored; every row is a live predicate; every list capped at **20**.
- `today` = the date in the **employee's stored timezone** (UTC if none).
- `OPEN` = state not in the closed states and not soft-deleted.
- `needsMe` (only with an Employee row):
  - `overdue` = my open items with `scheduledEnd < today`, oldest first; `daysLate = today − end (days)`.
  - `blocked` = my items in BLOCKED, latest change first.
  - `dueSoon` = my open items ending in `[today, today+4)`; `daysLeft = end − today`.
  - `risks` = unresolved risks addressed to me, oldest first; `firstItemId` = the first linked item by id.
  - `attendance` = present only if something is wrong: locked, streak > 0, invalid > 0 or missing > 0; lock is
    evaluated only when enforcement is on and the viewer is not an admin.
  - `dayLogPending` = my items whose today cell is offered but not confirmed (drives "Confirm today's log · N").
  - `notifications` = my unread, newest 20.
- `org` (for **everyone**, not just admins):
  - `blockedItems` = all BLOCKED items, latest change first; `downstream` for an Epic/Feature = number of open
    descendants (walked level by level, depth ≤ 8 as a cycle guard), 0 for leaves.
  - `overdueItems` = open items with `scheduledEnd < today`, ordered by end then number (stable).
  - `overdueProjects` = per active project: count of overdue items and `maxDaysLate` (from the earliest end), plus
    active projects past their deadline with none; sorted by `maxDaysLate` desc. *(Returned, not drawn on Home.)*
  - `openRisks` = unresolved risks, oldest first, with addressee names.
  - `unassignedUrgent` = unassigned open items of the top three priorities in any running sprint. *(Returned, not
    drawn.)*
- `done` = my last 7 days: state changes I made (closed if the target is a complete state, else moved, detail
  "FROM → TO"), my time entries (detail "Xh Ym"), my day entries ("N day(s) · note"), my comments (first 80 chars);
  merged, newest first, 20.

**Week chart** — scale `tallest = max(480, max attended)`; column height = `attended / tallest`; inner =
`logged / attended`. "Nothing logged" flag = first day with `date < today`, working, `attended > 0`, `logged = 0`.

**My work** — status pill precedence: due-soon > blocked > priority > none; over-estimate when `logged > estimate`.

**Hotkey `C`** — guards as in 4e; never fires over a dialog or menu.

---

## Data touched

| Entity | Fields read / written here |
|---|---|
| `User` | `email`, `passwordHash` (written by change-password), `role`, `active`, `mustChangePassword` (written), `employee` |
| `Employee` | `id`, `name`, `timezone`, `photoPath`, `joinedOn`, `active` |
| `WorkItem` | `id`, `number`, `title`, `kind`, `state`, `priority`, `projectId`, `scheduledEnd`, `blockedReason`, `assigneeId`, `parentId`, `deletedAt`, logged / estimate minutes |
| `WorkItemStateChange`, `TimeEntry`, `WorkItemDayEntry`, `WorkItemComment` | the "My activity" feed |
| `DeliveryRisk`, `DeliveryRiskAddressee`, `DeliveryRiskItem` | Risks table |
| `Project` (`code`, `name`, `deadline`, `active`), `Sprint` (`startsOn`, `endsOn`) | codes, overdue projects, running sprints |
| `Notification` | bell, Activity tab (`readAt` written) |
| `AttendanceRecord`, `CalendarDay`, lock settings | quality badge, lock state |
| Browser storage | session store, `authToken`, recent views, last project, theme |

---

## Pain points in the reference app

1. **Session security:** a long-lived bearer token in `localStorage` (XSS-readable), no refresh or revocation, a
   password change doesn't end other sessions, and the forced change isn't enforced by the API.
2. **No password recovery** and no self-service password change after the first one; an admin must relay a
   temporary password out of band.
3. **One level of navigation:** the sidebar shows only the current module, so moving between modules is a
   switcher menu or a trip to Home; a page listed in two modules makes the sidebar depend on history. Several real
   pages (leaves, adjustments, legacy dashboard) are reachable only by URL.
4. **Home is heavy and org-wide:** every viewer polls a 20-row organisation read every minute; long reasons spill
   into the Blocked "Why" column; two returned blocks (overdue projects, unassigned urgent) are never shown.
5. **Bell noise:** a pulsing warning strip plus a filled bell for any unread item, including old digests.
6. **Two timezones in play:** the board's "today" uses the employee's stored zone while every rendered time uses the
   browser's; near midnight they disagree.
7. **Data quality badge** shows a large unfiltered count to admins (every missing day of every employee since
   joining), which reads as alarm rather than a task list.
8. Errors outside a page boundary are uncaught (no route-level error page); the 404 says "Go to Modules" for a page
   that no longer has modules on it.
9. Sidebar collapse doesn't persist; the `system` theme can't be re-chosen once left.
10. The `C` hotkey has no discoverability (no shortcut sheet, no hint anywhere).

---

## TIDEMARK

**Look:** a calm pro workspace — off-white canvas, white cards with a hairline and no shadow, ink text, **one indigo
accent** (primary buttons, the active menu row's marker, links, focus ring). Status colours only as washes with
deep text (red = blocked/late, amber = at risk/due, green = done). Light first, with a dark theme.

### Shell

- **Sidebar** (slim, dark ink, 232px; icon rail 56px; sheet on mobile) — kit `siteHeader` console layout with
  grouped `menus` (**B9**: grouped sections, collapse to icon rail, count badges). Groups replace the reference's
  module switcher; all groups are visible at once, filtered by role:

| Group | Items (A = admin only) |
|---|---|
| My work | Home, My items, Time log, Daily progress |
| Plan | Gantt, Work items, Backlog, Board, Backlog maturation (A), Sprint planning (A), Projects (A) |
| People & time | Balances (`/balances`; employees see "My balance"), Attendance, Work calendar, Presence (A), Data quality (badge), People (A, `/people`) |
| Insights | Resource utilization (A), Analytics (A), Reports (A) |
| Admin (A) | Expertise, Logging lock, Payouts, Imports (time log, work items), Deleted items, AI plans, coding-assistant usage |

  Balances replaces the reference's ledger dashboard, legacy dashboard, adjustments sheet and leave page (Module 03),
  so leave and adjustments are no longer URL-only (fixing pain 3). Settings is not in the sidebar: user menu →
  Settings, with tabs Account · Security · Access tokens (Module 05). The Data quality badge counts **the viewer's own**
  open issues for everyone, and for admins "people with issues" rather than raw missing days (pain 7). Sidebar
  collapse persists per user (D16, fallback: `localStorage`).
- **Top bar** (white, 48px, hairline): page title area / breadcrumbs (**C27**, fallback `pageHeader.back`), a ⌘K
  search button (**C20** `commandPalette`, new — the reference has none), Ask, the bell (**C8**), theme toggle, and
  the avatar menu (kit account menu: name, email, timezone line, Settings, Sign out). The pulsing strip is dropped:
  the bell shows a count badge only; digests don't count toward it (pain 5).
- **Hotkeys** (**C20** `hotkeys`): `C` = new work item with the same guards and page presets; `G then H/B/T` = Home /
  Board / Time log; `?` opens a shortcut sheet; `⌘K` the palette. Fallback until C20 exists: a "New item" button in
  the top bar.
- **Toasts / menus** — **C21**. **Lock screen** — **C25** (Module 04).
- **404** — kit `emptyState` in the shell: "Page not found", "Go home" + "Go back". **Error** — kit error card per
  page plus a route-level error page (pain 8). **Loading** — kit skeletons per block.

### Auth

- Sign in: kit auth screen, split layout (calm illustration panel in the canvas tone, form card on white), email +
  password with reveal, inline errors, one indigo "Sign in". Same message for unknown / wrong / inactive.
- **Forced first password** kept: `User.mustChangePassword`, set when an admin creates a login with a temporary
  password, cleared by "Set a new password" — and **enforced by the API** (every route except `auth/*` answers 403
  "password change required" while set). Minimum 8 characters, must differ from the temporary one, confirm must
  match. Changing the password revokes other sessions.
- Also add: "Change password" in Settings (current + new + confirm), and an admin "Reset password" that issues a new
  temporary password shown once (**C24** `secretReveal`).
- Session: the kit's httpOnly cookie + refresh rotation (pain 1). Demo quick-login buttons only in the seeded demo
  build.
- **Gaps:** D15 (admin-created logins; today invite-only sign-up) and D14 (one-time secret). Generator fallback:
  employees sign up with an invite code; the forced-change flag is a boolean on the account that the shell checks
  and routes to a change-password form (*inferred*; needs a `mustChangePassword` guard in the runtime).

### Home

One page, `layout: "wide"`, drawn entirely from kit elements:

| Block | Draws it | Notes / gaps |
|---|---|---|
| Header: greeting, date · time, "Confirm today's log · N", "Log time" | `pageHeader` with actions | greeting by the viewer's hour; one filled indigo action |
| Three attention tables | `card` × 3 each with a `dataTable` (**B4** sticky header, fixed-height scroll body) and a segmented `toggle` *Everyone / Mine* | WHO = `avatar` with hover name (**C21** `hoverCard`); the Why column truncates with the full reason in a tooltip; the empty state = kit `emptyState` |
| My week | `chart` **B1** (two series overlaid: attended pale, logged solid; today marked; a "nothing logged" note) | fallback: a `meter` per day |
| Activity rail | `tabs` + **C8** (notification cards) and **C15** `timeline` (my activity); rail folds with **C19** `splitPane` | fallback: kit `notifications` block + a `dataTable` of recent changes |
| My work | `dataTable` with `status` pill, `meter` progress, logged / estimate, target end | sorted blocked → due soon → rest |
| Module chips | **dropped** (the grouped sidebar already shows every destination); replaced by nothing — Home starts with the attention row |
| Footer "Ask the assistant" | a plain link | — |

- **Data:** the board is one computed-on-read source — needs D1 (views) for overdue / blocked / downstream counts /
  due-soon / my activity. Fallback: separate `dataTable` sources with filters (`state = BLOCKED`, `scheduledEnd <
  today and open`, `assignee = me`) and no downstream count. Live refresh needs D9; fallback `each.live` polling at
  60s. Risks and Overdue projects use the same source in Insights.
- "Today" uses the **viewer's** timezone everywhere (one rule; pain 6).
- Show overdue projects as a fourth, collapsible table for admins only (data the reference computes and hides).

### Open questions (shell & home)

1. Should employees keep seeing everyone's Blocked / Overdue / Risks rows (reference: yes), or only their projects'?
2. Keep "everyone's" as the default of the attention tables, or default to Mine for employees?
3. Password policy beyond 8 characters (complexity, reuse)? Lockout after failed sign-ins (the reference has none)?
