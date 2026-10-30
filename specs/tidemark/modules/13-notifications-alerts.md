# Module 13 — Notifications & alerts

> Part of the TIDEMARK spec. Written from the reference app's API (`modules/notifications`, `daily-alerts`,
> `attendance-lock`, emitters in `work-items`), its web notifier (`components/notifications/**`, the home
> Activity card), the schema (`notifications.schema.prisma`, `locking.schema.prisma`), the daily-alerts design
> note and its three revisions, and the look-only exploration (home screenshot, top bar).
> Markers: *observed* = seen in the running app; *(from code)* = read in source; *(inferred)* = a deduction.
> No real people, items, counts or brand appear here; examples use made-up formats only.

## Purpose & users

The notification module is the **push half** of the app. Most facts it reports already live on a record (a block
reason on an item, a date-change reason, a risk, a missing attendance day); a notification is that same fact
**addressed to the person who needs to act**. It has three producers and one surface:

| Producer | Trigger | Kinds |
|---|---|---|
| Human actions on work | a patch that blocks an item or pushes its finish later; a risk addressee added; a comment @mention; a Story recording a short day | `CHILD_BLOCKED`, `EPIC_BLOCKED`, `CHILD_DATE_PUSHED`, `RISK_ADDRESSED`, `COMMENT_MENTION`, `CHILD_PROGRESS_SHORT` |
| Attendance-lock sweep (hourly) | a person's run of unlogged working days opens, then crosses the lock threshold | `ATTENDANCE_WARNING`, `ATTENDANCE_LOCKED` |
| Daily-alerts sweep (once a day, early morning local) | stale blocks, unplanned leaves, consecutive unlogged days | `BLOCKED_STALE`, `PLAN_MISSING`, `DAYS_UNLOGGED` and the three `*_DIGEST` kinds |

**Users.**
- **Employee** — sees only their own list; marks read; opens the item or the time log from a card.
- **Admin** — same, plus a **"Viewing"** picker to read (and mark read) any employee's list; receives the
  three digests and a copy of every `ATTENDANCE_LOCKED`; can trigger both sweeps by hand.
- **Nobody** gets e-mail or push: delivery is in-app only (bell panel + home Activity card) *(from code; e-mail
  and push are listed as out of scope in the design note)*. There is no `/notifications` page.

## Screens

### 1. Top-bar notifier (bell + attention strip) — every signed-in route

- **Role:** all. Mounted once in the top bar, so it also owns the single live stream for the whole app *(from code)*.
- **Layout** *(observed + from code)*: in the top bar's right cluster (after "Ask", before the theme toggle and
  avatar). Two controls that open the same panel:
  1. **Attention strip** — shown only while unread > 0 and on ≥ md screens: a rounded pill in the *attention*
     wash/text pair, a warning-triangle icon, the sentence "N items require your attention" / "1 item requires
     your attention", a slow pulse animation. Hidden at zero (the observed state on the home screenshot: plain
     grey bell, no strip).
  2. **Bell** — 28 px round button. Unread > 0: attention wash disc + attention-coloured icon + a count badge
     (top-right, attention fill, white digits, "99+" past 99, a pop animation when the number changes).
     Zero: muted grey icon, no badge.
- **A11y:** strip label "N items require your attention. Open notifications"; bell label "Notifications, N
  unread" or "Notifications"; both `aria-expanded`. The popover is anchored to the **whole cluster**, not to
  either button, because the strip unmounts when the count reaches zero while the panel is open *(from code)*.
- **Data:** `GET /notifications/unread-count` (polled every 60 s as a safety net) + the SSE stream (§3).
- **Admin subject:** the notifier keeps its own "picked employee" state, seeded from the signed-in admin; it is
  never shared with the Time Log's picker *(from code)*.

### 2. Notifier panel (popover below the bar)

- **Role:** all; admin gets the extra "Viewing" row.
- **Size:** list column 470 px; with a card selected a 400 px **detail pane** slides in to the right; height is
  capped at the free space below the bar; width capped at viewport − 32 px *(from code)*.
- **Sections, top → bottom** *(from code)*:

| # | Section | Content / behaviour |
|---|---|---|
| a | Head | "Notifications" + unread count pill (attention wash) + **Mark all read** (text button; hidden at zero; disabled while pending) |
| b | Viewing (admin only) | label "Viewing" + the employee combobox used by the Time Log (search by name/code, "self" pinned) |
| c | Unread / All | segmented control (`tablist`). **Unread is selected on every open.** Unread shows the unread count; All shows `total` once loaded |
| d | Category pills | `radiogroup`: **Everything**, **Blocked**, **Plan**, **Attendance**, **Other**. Each pill: tone dot, label, its *unread* count (from `byKind`, never from the rows on screen); pressing the active pill again clears it. Narrowing is **server-side** (`kinds=` list) |
| e | List | one flat run, newest first, split by **day groups**: Today · Yesterday · Last 7 days · Older (viewer's calendar days, not 24-hour spans). Sticky group headers (uppercase 13 px on a hairline). Footer "Showing the latest N of M" when more exist |
| f | Detail pane | see §2.2 |

- **States** *(from code)*:

| State | What shows |
|---|---|
| Loading / switching filter | "Loading…" (a placeholder page from the previous filter is never shown as rows) |
| Empty, Unread, no filter | "You're all caught up." + "New blocks, missing plans, unlogged days and risks land here." |
| Empty, All, no filter | "No notifications yet." + "Everything you have ever been told will be listed here." |
| Empty with a category | "No [unread] {category} notifications." + "Choose Everything to see the other categories." |
| More than one page | first 50 rows; "Showing the latest 50 of M" (no pager) |

- **Sticky rows:** the Unread tab empties as cards are read; rows already seen under the current tab + filter +
  person are **kept in place** (updated, never dropped) until the panel closes, so a card never jumps from under
  the pointer *(from code)*.

#### 2.1 Category map (exhaustive over the enum — a new kind fails to compile)

| Category | Tone (wash + text, never solid) | Icon | Kinds |
|---|---|---|---|
| Blocked — "Work that is stuck" | error | alert-triangle | `CHILD_BLOCKED`, `EPIC_BLOCKED`, `BLOCKED_STALE`, `BLOCKED_STALE_DIGEST` |
| Plan — "Dates and estimates to fill in" | attention | calendar-clock | `CHILD_DATE_PUSHED`, `PLAN_MISSING`, `PLAN_MISSING_DIGEST` |
| Attendance — "Days without a record" | info | calendar-check | `ATTENDANCE_LOCKED`, `ATTENDANCE_WARNING`, `DAYS_UNLOGGED`, `DAYS_UNLOGGED_DIGEST` |
| Other — "Risks and progress" | neutral | flag | `RISK_ADDRESSED`, `CHILD_PROGRESS_SHORT`, `COMMENT_MENTION` |

#### 2.2 The card (`NotificationRow`) — used by the panel and by the home Activity card

Skeleton *(observed on home + from code)*:
1. **Rail** — 3 px full-height stripe in the category tone; solid while unread, 25 % opacity once read.
2. **Eyebrow** — the *verdict* in the tone colour (semibold) + relative time at the right edge (home shows the
   date as `YYYY/MM/DD`).
3. **Headline** — two-line clamp; medium weight while unread, dimmed when read.
4. **Facts** — small chips (20 px, tabular digits); toned only when the fact *is* the severity.
5. **Text** — the quoted reason or excerpt, muted.
6. **"by {actor}"** — when a person caused it.
7. **Guidance** (stale block only) — the "Review it: …" tail of the reason, faint.
8. **Action** — a ghost pill `Open ›` (item) or `Time log ›` (`DAYS_UNLOGGED`); otherwise an unread dot.
9. **Digest members** inline in a bordered mini-table: first 4, then "Show all N" / collapse.

Clicking the card body **marks it read and selects it** (opens the detail pane); only the action pill navigates.

| Kind | Verdict | Headline | Facts | Text |
|---|---|---|---|---|
| `CHILD_BLOCKED` | Blocked below you | `#n Title` of the child | — | "reason" or "No reason given." |
| `EPIC_BLOCKED` | Epic blocked | `#n Title` | — | "reason" / "No reason given." |
| `CHILD_DATE_PUSHED` | Finishes later | `#n Title` | `old end → new end` | date-change reason (may be empty: a Gantt drag sends none) |
| `CHILD_PROGRESS_SHORT` | Reported a short day | `#n Title` of the Story | — | the day's reason |
| `RISK_ADDRESSED` | Risk addressed to you | the risk title | `#n Title` of the linked item | — |
| `COMMENT_MENTION` | Mentioned you | "{actor} mentioned you on #n Title" | — | "excerpt" (≤ 200 chars, mentions rendered as @Name) |
| `ATTENDANCE_WARNING` | Time not logged | the warning sentence | — | — |
| `ATTENDANCE_LOCKED` | Attendance locked | the lock message | — | — |
| `BLOCKED_STALE` | Blocked {d} days | `#n Title` | `{d}d` (error tone), `since D Mon`, `by {name}` | "blocked reason" / "No reason recorded." + guidance |
| `PLAN_MISSING` | Missing plan | `#n Title` | `No estimate` / `No start` / `No end` (attention tone) | — |
| `DAYS_UNLOGGED` | {k} days unlogged | "No attendance or logged time for k working days" | up to 6 `D Mon` chips (info tone), then `+N` | — |
| `BLOCKED_STALE_DIGEST` | Unassigned, blocked over a month | the digest sentence | — | members: `#n · title · project code` |
| `PLAN_MISSING_DIGEST` | Unassigned, missing a plan | the digest sentence | — | members as above |
| `DAYS_UNLOGGED_DIGEST` | Team days unlogged | the digest sentence | — | members: `name · {streak}d` |

"Reason-led" kinds (risk, lock, warning, unlogged, digests, mention) use `reason` as the headline and show the
item as a fact; the rest lead with the item.

#### 2.3 Detail pane (`NotificationDetail`)

| Part | Content |
|---|---|
| Header | tone dot + category label (uppercase) + close × |
| Title | the verdict (15 px) |
| Subline | the reason (reason-led kinds) or `#n Title` |
| Meta | date `YYYY/MM/DD` · relative time · Read/Unread chip |
| **What to do** | one paragraph of plain guidance per kind, in the category wash (see table below) |
| **Details** (key/value) | Action by (actor name, or "System" for sweep kinds, or "Not recorded"); Item; Type · state; then per kind: Blocked since (`D Month YYYY · d days`), Blocked by, Reason; Missing (Estimate, Start date, End date); Working days (count) + Days (one per line, `Wkd D Month YYYY`, mono); Finish moved (`old → new`); Reason |
| Members (digests) | "All N items" (each opens the item dialog) or "All N people" (each goes to `/attendance?employeeId=…`) |
| Footer | the one forward control: **Open item** or **Go to time log** |

Guidance copy, paraphrased *(from code)*:

| Kind | What to do |
|---|---|
| `BLOCKED_STALE` | Review: change state if no longer blocked, update the reason, or leave it; discuss with an admin if you cannot unblock it |
| `PLAN_MISSING` | Open the item and add the missing estimate/dates so the plan and Gantt can schedule it |
| `DAYS_UNLOGGED` | Record attendance for each day and log the time worked; ask an admin to record leave/holiday days |
| `CHILD_BLOCKED`, `EPIC_BLOCKED` | Read the reason, decide whether the block needs you, act or raise it with the blocker |
| `CHILD_DATE_PUSHED` | Check whether your own dates still hold; move them if not |
| `CHILD_PROGRESS_SHORT` | Record the Feature's own day knowing what happened underneath |
| `RISK_ADDRESSED` | Open the flagged item and address the risk, or say why it cannot be |
| `ATTENDANCE_LOCKED` | Attendance and Time Log are locked for those days until an admin unlocks; contact an admin |
| `ATTENDANCE_WARNING` | Log the missing days now, before they lock |
| `*_DIGEST` | Assign an owner or close them (items); follow up with each person (people) |
| `COMMENT_MENTION` | Open the item to read the comment and reply |

**Following a card** *(from code)*: item kinds → the **work-item dialog opens over the current page** (no route
change; a mention scrolls to/focuses the comment); `DAYS_UNLOGGED` → `/time-log`; digests have no single target —
their members carry the links. The panel closes on follow. On the home card, an item goes to its page instead
of a dialog.

### 3. Live stream (SSE)

| Aspect | Rule *(from code)* |
|---|---|
| Endpoint | `GET /notifications/stream` (Server-Sent Events; `employeeId` query honoured for admins only) |
| Payload | exactly the unread-count body `{employeeId, count, byKind}`; sent **once on connect**, then on every change for that recipient |
| Heartbeat | a `ping` event with `{}` every 25 s (under common 60 s proxy idle timeouts) |
| Fan-out | an in-process subject keyed by Employee id; every emitter, mark-read, mark-all-read and risk-delete sweep pushes the recipient's id. Multi-instance deploys only push from the instance that served the write — the 60 s poll covers the gap |
| Client | a fetch-based stream reader (keeps the bearer header, not a URL token); writes the count straight into the cache, then invalidates the list and the home attention query; reconnects 3 s after any end; skipped where streaming bodies are unavailable |
| Auth | 401 on the stream redirects to sign-in like any call; all polling is disabled while signed out |

### 4. Home "Activity" card — `/home` right rail

*Observed*: card "Activity" with tabs **Notifications** (unread count pill in info tone) · **My activity**;
"Mark all read" at the card's top-right while unread > 0. It renders the same `NotificationRow` cards (first N,
then a note "and N more in the notifier"); empty state "Nothing has happened yet — What happens to your items
lands here." Fed by the same list query and kept live by the same stream. (The rest of `/home` belongs to
module 12.)

### 5. Admin triggers (no dedicated page)

| Control | Where | Endpoint | Confirm |
|---|---|---|---|
| Run daily alerts now | API only (Swagger); no UI | `POST /daily-alerts/run` | — (idempotent through the gate) |
| "Run sweep now" (lock notices) | Attendance lock admin page (module on attendance) | `POST /attendance-lock/evaluate` | dialog "Run the sweep now?" → "Run sweep" (it notifies real people); result lists who was told |

## Endpoints

| Method + path | Role | Input | Output / effect |
|---|---|---|---|
| `GET /notifications` | any; `employeeId` admin-only (employee is forced to self; admin with no employee row must name one) | `page ≥ 1`, `pageSize 1–50` (default 20; web asks 50), `unreadOnly` (literal true/false only), `kinds` (comma list, each must be a valid kind, non-empty) | `{employeeId, page, pageSize, total (follows filter), unread (always the unfiltered unread), notifications[]}`; row = `{id, kind, reason, previousEnd, newEnd, readAt, createdAt, actorName, payload, commentId, workItem{id, number, title, kind, state, projectId} \| null}` |
| `GET /notifications/unread-count` | as above | `employeeId?` | `{employeeId, count, byKind{kind: n}}` (one group-by; total = sum) |
| `GET /notifications/stream` | as above | `employeeId?` | SSE (§3) |
| `POST /notifications/read-all` | as above | `employeeId?` | 204; stamps `readAt` only on unread rows (keeps the audit of when older rows were seen) |
| `POST /notifications/:id/read` | as above | `employeeId?` | 204; scoped to the recipient (cannot clear another's by id); idempotent on a read row; 404 if not theirs |
| `POST /daily-alerts/run` | ADMIN | — | `RunSummary {day, emitted{kind: n}, skipped, errors[]}` |
| `POST /attendance-lock/evaluate` | ADMIN | — | `{announced: employeeId[]}` |
| `GET/PUT /attendance-lock/settings`, `GET /attendance-lock`, `POST /attendance-lock/:employeeId/unlock` | ADMIN | — | lock settings / roster / amnesty (owned by the attendance module; listed for the sweep's inputs) |

Client mark-read and mark-all-read are **optimistic** on both the rows and the badge (badge never goes negative;
rollback on error; refetch on settle) *(from code)*.

## Business rules & computations

### R0. Routing of every kind

| Kind | Raised when | Recipient(s) | Silent when | Code path |
|---|---|---|---|---|
| `CHILD_BLOCKED` | a patch moves a non-Epic item **into** BLOCKED (`dto.state = BLOCKED` and it was not already) | assignee of the item's **direct parent** (after the patch — a re-parent sends it to the new owner) | no parent; parent unassigned. No ancestor walk, no project fallback | work-item patch → `onChildPatched` → `recipientFor` |
| `EPIC_BLOCKED` | an **Epic** moves into BLOCKED | one configured escalation person (env: an e-mail resolved to an active user + active employee on every emit) | address matches no active user/employee (logged warning) | same |
| `CHILD_DATE_PUSHED` | a patch moves `scheduledEnd` **later**; both old and new must be real dates (first scheduling or clearing is not a delay; a pull-in is not news) | direct parent's assignee | as `CHILD_BLOCKED` | same; stores `previousEnd`, `newEnd`, the date-change reason |
| (one patch, both) | blocks and pushes at once | — | one row only: **the block is the headline** | `recipientFor` returns at most one |
| `CHILD_PROGRESS_SHORT` | a **Story** records a day value < 1 in the progress ledger and that day was not already < 1 (first entry or ≥ 1 before) | assignee of the Story's parent, only if that parent is a **Feature** | day ≥ 1; already short; not a Story; no parent; parent not a Feature; parent unassigned | day-entry write (after commit) → `onStoryDayShort` → `shortfallRecipient` |
| `RISK_ADDRESSED` | a risk is created with addressees, or an update **adds** addressees | each **newly** added addressee (set difference, de-duplicated); `workItemId` = the risk's first linked item; `reason` = risk title | unchanged set; removals | risk create/update → `onRiskAddressed` |
| `COMMENT_MENTION` | a comment is created, or edited to add mentions not in the previous body | each newly mentioned **active** employee **other than the actor** | actor mentioning themselves; inactive | comment write → `onCommentMentions` |
| `ATTENDANCE_WARNING` | lock enforcement **on**, the person's gap streak > 0 but below the threshold; once per streak | the employee only | enforcement off; already warned for this streak | lock sweep |
| `ATTENDANCE_LOCKED` | enforcement on and streak ≥ threshold; once per streak | the employee **and every active admin with an employee row** (deduplicated; employee first) | enforcement off; already announced | lock sweep → `lockRecipients` |
| `BLOCKED_STALE` | assigned open item in BLOCKED ≥ 30 days | the assignee | gate (R4) | daily sweep R1 |
| `PLAN_MISSING` | assigned open **leaf** missing estimate, start or end | the assignee | gate | daily sweep R2 |
| `DAYS_UNLOGGED` | active person with ≥ 3 consecutive missed working days | that person | gate | daily sweep R3 |
| `BLOCKED_STALE_DIGEST` / `PLAN_MISSING_DIGEST` | R1 / R2 matches with **no assignee** | every active admin with an employee row, one row per admin per run | digest gate (R4) | daily sweep |
| `DAYS_UNLOGGED_DIGEST` | **every** lapsed person from R3 (assigned or not — people have no assignee) | every admin | digest gate | daily sweep |

General rules *(from code)*:
- **Self-notification is not suppressed** for the work kinds (blocking your own task under your own story still
  tells you) — mentions are the exception.
- **Emitters never throw**: a notification is a report about an operation and must not fail it; failures are
  logged and swallowed. Item-kind emitters run **after** the write commits.
- **Recipient ids are Employee ids**; the actor is a User id. Sweep kinds have a null actor (shown as "System").
- **Cleanup**: hard-deleting a work item deletes its notifications; deleting a risk deletes its notifications
  and pushes the affected badges. Soft-deleted items keep their rows (the list joins titles regardless of
  deletion).

### R1–R3. Daily-alerts rules

| Rule | Candidate set | Condition | Payload | Sentence (paraphrased format) |
|---|---|---|---|---|
| R1 stale block | live items not in a closed state (complete states + REMOVED) | `state = BLOCKED` and `days = today − blockedSince ≥ blockedDays` (default **30**). `blockedSince` = date of the **latest** transition into BLOCKED; with no history, `updatedAt` and the blocker left unnamed | `{blockedSince, days, blockedByName \| null, blockedReason \| null}` | "#n "Title" has been blocked for d days (since D Mon) [by Name] — reason: "…" / no reason recorded. Review it: change the state, update the reason, or leave it if it is still blocked." |
| R2 missing plan | same open set | item is a **leaf** (no live children) and at least one of `estimateMinutes`, `scheduledStart`, `scheduledEnd` is null. Containers are never flagged (their dates roll up) | `{missing: ('estimate'\|'start'\|'end')[]}` | "#n "Title" has no estimate, start date or end date. Add them so it can be planned." |
| R3 unlogged days | active employees | walk back from **yesterday** (today is never counted) up to `lookbackDays` (default **21**); skip non-working days (calendar `isWorkingDay`, else weekend heuristic); a day with a leave or holiday record is **excused** (neither counted nor breaking the streak); a day before `joinedOn` stops the walk; a day is **missed** unless it has a *present* record (OFFICE or HOME; BREAK alone is not presence) **and** at least one time entry; the walk stops at the first fully covered day. Fire when `streak ≥ unloggedDays` (default **3**) | `{days: ISO[] oldest first}` | "You have no attendance or logged time for k working days: 15, 16 and 17 Sep. Add them in Attendance and Time Log." (day lists collapse the month when all in one month) |
| Digests | unassigned R1/R2 matches sorted by number; R3 lapsed people sorted by streak desc then name | at least one match | items: `{id, number, title, kind, projectCode, detail}`; people: `{employeeId, name, streak, days}` | "N unassigned items have been blocked for over 30 days." · "N unassigned items are missing an estimate or dates." · "N employees have 3 or more working days without attendance or logged time." |

Each person's "today" is computed in **their own time zone** (employee `timezone`, else UTC) for R3; the run's
day is computed in the configured office zone.

### R4. Repeat gate (once, then weekly)

- **Individual kinds** — `dueNow`: raise only if there is **no row of the same kind for the same recipient
  (and, for R1/R2, the same item) created within the last `renotifyDays`** (default **7**). So: once, then again
  every 7 days while the condition holds; nothing is sent when it resolves.
- **Digests** — `digestDue`: raise to an admin only if **at least one current member is absent from every
  digest of that kind sent to that admin within the window**; when raised, it lists **all** current members.
- Rows written by a run carry the run's `now` as `createdAt` so the next gate compares like with like.
- The gate reads the `Notification` rows themselves — they are the record; there is no run-history table.

### R5. Daily sweep schedule

| Knob (env) | Default | Meaning |
|---|---|---|
| `DAILY_ALERTS_TZ` | the office's IANA zone | zone whose local hour gates the run |
| `DAILY_ALERTS_HOUR` | 6 | earliest local hour (0–23) |
| `DAILY_ALERTS_TICK_MS` | 5 min | tick period; each tick asks "past the hour?" and "already run today?" |
| `DAILY_ALERTS_BLOCKED_DAYS` | 30 | R1 threshold |
| `DAILY_ALERTS_UNLOGGED_DAYS` | 3 | R3 threshold |
| `DAILY_ALERTS_LOOKBACK_DAYS` | 21 | R3 walk bound |
| `DAILY_ALERTS_RENOTIFY_DAYS` | 7 | gate window |
| `DAILY_ALERTS_SWEEP` | on | `off` disables (also off under tests) — lets a second instance leave it to the first |

- First tick 60 s after boot; a process that was down at the hour runs on its first tick after (catch-up).
- The day is **claimed before running** (in memory); a run that throws is not retried that day. A restart later
  the same day runs again — harmless because of the gate.
- Within a run, a failing rule or recipient is one entry in `errors`; the rest continue. If the gate's rows
  cannot be loaded, the run says nothing at all that day (better silent than duplicated).

### R6. Attendance-lock sweep notices

| Aspect | Rule *(from code)* |
|---|---|
| Period | hourly (`ATTENDANCE_LOCK_SWEEP_INTERVAL_MS`), first run 60 s after boot |
| Guard | does nothing while lock enforcement is **off** (it ships off) |
| Lock verdict (derived, never stored) | streak = consecutive **working days without any time entry**, ending at the most recent completed working day, ignoring days before `joinedOn` and on/before an amnesty date. **Attendance records and leave do not cover a day** (only logged time does). Locked when `enabled ∧ streak > 0 ∧ streak ≥ thresholdDays` (default 3, admin range 1–30) |
| Per employee | locked → claim `notifiedStreakStart` → `ATTENDANCE_LOCKED` (reason = admin message with `{days}` substituted); streak > 0 but not locked → claim `warnedStreakStart` → `ATTENDANCE_WARNING` ("You have k working days without logged time; after T days those days lock and only an admin can fill them."); streak = 0 → clear both claims so a later gap is news again |
| Once per episode | the episode's identity is the streak's first day; the claim is a compare-and-set on the per-person lock-state row (safe across instances); an admin unlock (amnesty through the last completed working day) also clears the claims |
| Effect of a lock | writes to attendance/time on **the gap days only** return HTTP 423 with the lock status; the person can still record today and fix days they did log; admins are never blocked. The lock state also rides on the session payload so the shell can show the locked screen |
| Message | admin-editable plain text (1–2000 chars), never rendered as markdown/HTML; the default is a light-hearted note asking the person to contact an admin |

### R7. Unread maths & display

- Badge = `count` from unread-count; `byKind` folds into the four category counts; unknown kinds ignored.
- Panel head prefers the loaded list's `unread` over the standalone count (avoids a pill disagreeing with the
  cards under it).
- `badge = n > 99 ? "99+" : n`.
- Day group of a row: `age = calendarDays(createdAt in viewer tz, today in viewer tz)`; 0 → Today, 1 →
  Yesterday, 2–6 → Last 7 days, else Older.

## Data touched

| Entity | Fields | Notes |
|---|---|---|
| `Notification` | `id`, `employeeId` (recipient, Employee id), `kind`, `workItemId?`, `riskId?`, `commentId?`, `reason?` (text copied at emit time), `previousEnd?`, `newEnd?` (date-pushed only), `actorUserId?` (User id; null for sweeps), `payload?` (JSON: sweep detail / digest members), `readAt?` (timestamp, null = unread), `createdAt` | Indexes: (recipient, readAt) for the count; (recipient, createdAt) for the list; workItemId, riskId, commentId for by-hand cleanup (no FKs) |
| `NotificationKind` | 14 values (table R0) | |
| `AttendanceLockSettings` | singleton: `enabled` (default false), `thresholdDays` (default 3), `lockedMessage`, `updatedByUserId`, `updatedAt` | read by the lock sweep |
| `AttendanceLockState` | per employee (unique): `notifiedAt`, `notifiedStreakStart`, `warnedStreakStart`, `amnestyThroughDate`, `unlockedByUserId`, `unlockedAt` | the two once-per-streak claims + amnesty |
| Read only | `WorkItem` (state, assignee, parent, estimate, dates, blockedReason, updatedAt, deletedAt), `WorkItemStateChange` (into BLOCKED), `Project.code`, `Employee` (active, timezone, joinedOn, name, userId), `User` (role, active), `CalendarDay.isWorkingDay`, `AttendanceRecord.type`, `TimeEntry.date`, `WorkItemDayEntry` (via the ledger write), `DeliveryRisk*`, `WorkItemComment` | |

## Pain points in the reference app

1. **Two definitions of "unlogged"**: the daily alert misses a day without (present attendance **and** time),
   excusing leave/holidays; the lock counts only time entries and does **not** excuse leave. A person on
   approved leave can be warned/locked yet never get a `DAYS_UNLOGGED`, and vice-versa. The thresholds (3)
   are separate settings too (env vs admin page).
2. **The warning fires at streak 1**, i.e. on the first missing working day, hourly-checked — noisy right after
   a weekend for anyone who logs in the evening.
3. **Escalation by a hard-wired e-mail** in config for blocked Epics: one person, silently nobody when it does
   not resolve; no per-project owner.
4. **Routing stops at the direct parent**: a block under an unassigned Story tells nobody; no project-level fallback.
5. **Panel caps at 50 rows** with "Showing the latest 50 of M" and no paging or search; there is no full-page inbox.
6. **No delivery outside the app** (no e-mail/digest mail), no snooze, no "don't tell me again", no per-user
   preferences or thresholds.
7. **In-memory fan-out**: with more than one API instance the bell lags up to the 60 s poll; the daily sweep's
   "already ran" is in memory (relies on the gate to avoid duplicates).
8. **Notifier redesigned four times in one day** (floating draggable bubble → grouped-by-category board →
   top-bar bell + strip → flat day groups + detail pane): the code carries traces of each (e.g. guidance copy
   in two places — the stale-block sentence and the detail pane).
9. **Digest threshold text is fixed** in the guidance ("over a month", "three or more") even though the
   thresholds are env-configurable.
10. **Lock default copy** is jokey and names a specific person to contact — fine for one office, wrong as a product default.

## TIDEMARK

**Design** — "calm pro workspace": off-white canvas, white cards, ink text, one **indigo** accent; status uses
soft wash + text tones only (error/attention/info/neutral), never solid fills. The bell lives in the slim dark
sidebar's footer cluster (and the top bar on narrow screens); the panel is a white card with hairlines.

**Navigation.** No sidebar entry for the panel. An **Inbox** page is added under **My work** (`/inbox`) — the
full list the reference app lacks — and the bell's "See all" goes there. Admin sweep controls sit under
**Admin → Alerts & locks**.

**What changes**

| Area | TIDEMARK decision |
|---|---|
| Kinds | Keep all 14 kinds and the R0 routing table. Replace the e-mail escalation with a **per-project "escalation owner"** field (fallback: all admins) |
| One "unlogged" rule | A single rule shared by the daily alert and the lock: a working day is *covered* by logged time **or** an approved leave/holiday; one admin-set threshold. The warning starts at `threshold − 1` days, not day 1 |
| Panel | Unread/All, category pills with unread counts, day groups, detail pane, inline digest members — as the reference, but with "See all in Inbox" instead of the 50-row note |
| Inbox page | Full paged list with the same filters + search by item number/title, and bulk "mark read" |
| Live | Bell count kept live (stream where available, poll fallback) |
| Sweeps | Daily alerts at a configurable local hour; lock notices as part of the same daily pass plus on demand; both admin-runnable with a confirm |
| Copy | Thresholds rendered from settings everywhere (no "over a month" literals); neutral lock message template with `{days}` |
| Preferences (new, P2) | Per-person mute per category (not for lock/attendance), kept server-side |

**Kit elements & blocks per screen**

| Screen | Drawn with | Gaps |
|---|---|---|
| Bell + strip | `siteHeader` (B9 console sidebar) account cluster with a count badge; `status` pill for the strip | B9 |
| Notifier panel | **C8 `notificationCenter`** — Unread/All switch, category pills from a kind→category map, day groups, detail pane, digests listing members, one stream feeding bell + home card | C8 (P0 · M) |
| Card | part of C8; facts as `status` chips; actions link via href templates | D18 (href templates) |
| Detail pane | C8 detail slot with `facts` (key/value) and a guidance `card` | — |
| Work-item dialog from a card | B11 stacked record dialog | B11 |
| Home Activity card | C8 compact mode inside a `card` with `tabs` | — |
| Inbox page | `pageHeader` + `filters` (B8 chips) + `dataTable` with `pagination`, row → detail drawer | B8 |
| Admin › Alerts & locks | `card` + `facts` (thresholds), `dialog` confirm for "Run now", `dataTable` of the last run's summary | D17 |
| Lock notice for the person | **C25 `lockScreen`** (missing days listed, links to fix) when a write answers 423 | C25 |

**Generator fallback (what the manifest can do today)**

- **C8 missing** → the kit **`notifications` block** on `/inbox` over a `Notification` entity (recipient-scoped
  `each`), with a `toggle` for read and `filters` on category; the bell shows a stored unread count.
- **D9 (live/SSE) missing** → `each.live` polling (60 s) for the bell count and the home card.
- **D17 (scheduled sweeps over aggregates) missing** → the daily rules cannot run on a clock. Fallback: an
  admin **"Run daily alerts"** procedure (button on Admin › Alerts & locks) that evaluates the three rules over
  stored `DaySheet`/item rows and writes `Notification` rows, with the once-a-week gate expressed as a
  `notExists` check on a row of the same kind/recipient/item newer than 7 days. Human-action kinds
  (`CHILD_BLOCKED`, `CHILD_DATE_PUSHED`, `RISK_ADDRESSED`, `COMMENT_MENTION`, `CHILD_PROGRESS_SHORT`) are
  emitted as **steps of the workflows** that cause them (patch/block, risk addressee add, comment post,
  day-entry write), which the generator already supports.
- **D1 (computed-on-read)** → streaks and lock verdicts come from stored per-day totals kept by `aggregate`
  steps (the same `DaySheet` used by D8), not recomputed from raw rows.
- **D18** → per-kind card targets ("Open item" vs "Time log") use a per-kind `href` column on the row until href
  templates exist.
- Seed: a handful of notifications of every kind per demo person (made-up items), some read, some unread,
  spread over today / yesterday / last week / older so every day group and category pill shows.

## Open questions

1. Should `ATTENDANCE_LOCKED` still copy **every** admin, or only the person's manager/escalation owner?
2. Is the Inbox page wanted, or is the panel enough (the reference team decided against a page)?
3. One shared "unlogged" definition — confirm that leave excuses a day for the **lock** too (the reference
   deliberately did not).
4. Should a digest also reach project leads for their own projects' unassigned items, not only admins?
