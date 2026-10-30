# Module 05 — People, expertise & settings

> Part of the TIDEMARK spec. Written from the reference app's source (web `apps/web/src`, API
> `apps/api/src/modules/attendance/employees`, `expertise`, `api-tokens`, Prisma `base`, `p4`, `api-tokens`
> schemas, design docs for expertise admin and the agent (MCP) server) and from the look-only exploration of the
> running app. *(observed)* = seen in the exploration, *(from code)* = read in source, *(inferred)* = deduced.
> No real names, emails, codes or counts are reproduced; formats are described instead.

## Purpose & users

This module holds **who works here** and **how a person signs in with tools**:

- **Employees** (`/employees`, `/employees/[id]`): the roster. An admin adds a person, which creates both the
  login account (`User`) and the roster row (`Employee`) in one step. The admin also edits roster facts (role,
  pay type, home timezone, committed hours, join and confirmation dates, expertise, active flag), sets the photo,
  resets a forgotten password, and removes people. The profile page sums up what a person carries: work items,
  logged time, attendance and projects.
- **Expertise** (`/expertise`): the skill list people (and work items) are tagged with. The project Team dialog,
  profile badges, the Gantt "Skill" view, the scheduler's matching and the sprint report's per-skill burndown all
  read it. Admins add, rename, archive or restore, and delete entries.
- **Settings** (`/settings`): every signed-in person. It shows a read-only account card and the **personal access
  tokens** card, where a person mints long-lived bearer tokens so an AI coding agent can act as them through the
  app's MCP endpoint.

| User | Employees | Profile | Expertise | Settings |
|---|---|---|---|---|
| ADMIN | full CRUD, reset password, photo | full | full CRUD | own account + own tokens (an admin token carries admin rights) |
| EMPLOYEE | — ("Admins only" empty state) | — | — (read API only, through pickers) | own account + own tokens |

## Screen inventory

| # | Screen | Route / entry | Role | Kind |
|---|---|---|---|---|
| 1 | Employees roster | `/employees`; Admin module, first sidebar row ("the roster") | ADMIN | page |
| 1a | Add / Edit employee | "Add employee" button; row menu "Edit" | ADMIN | dialog (820 px, two panes) |
| 1b | Reset password (confirm → reveal) | row menu "Reset password" | ADMIN | dialog, two steps |
| 1c | Remove employee | row menu "Delete" | ADMIN | confirm dialog |
| 2 | Employee profile | `/employees/[id]`: a name link in the roster, or row menu "View" | ADMIN | page |
| 3 | Expertise | `/expertise`; Admin module, second row | ADMIN | page |
| 3a | Add / Rename expertise | "Add expertise"; row menu "Edit" | ADMIN | dialog (440 px) |
| 3b | Delete expertise | row menu "Delete" | ADMIN | confirm dialog (destructive) |
| 3c | Expertise picker | inside 1a and the project Team dialog | ADMIN | multi-select field |
| 4 | Settings | user menu (avatar, top right) → "Settings" | all | page |
| 4a | Token reveal callout | after "Create token" | all | inline panel (not a dialog) |
| 4b | Revoke token | "Revoke" on a token row | all | confirm dialog |

All four pages sit behind a client `RoleGate`. A non-admin sees a centred empty state ("Admins only", "You don't
have access to this page"). The API's `@Roles('ADMIN')` is the real gate *(from code)*.

---

## Screens

### 1. Employees — `/employees`

**Layout** *(observed + from code)*, top to bottom inside the console shell (Admin module sidebar):
1. **Page header**: title "Employees" and a primary button, **Add employee**, on the right.
2. **KPI row** (4 tiles, 2 columns on `sm`, 4 on `lg`):

   | Tile | Value | Hint | Visual | Tone |
   |---|---|---|---|---|
   | Employees | roster size (all rows, active or not) | "headcount over time" | mini area: cumulative headcount by join year | — |
   | Active | count of `active` | "N inactive" | progress bar active / total (green) | positive |
   | On probation | count with probation standing | "awaiting confirmation" | progress bar probation / total (violet) | warning when > 0 |
   | Timezones | distinct `timezone` values | "regions represented" | split bar by region with a legend (`Region n%`) | — |

3. **Charts row** (2 cards):
   - **Team by region**: a horizontal bar list of region → headcount, sorted by count, descending. The empty
     state is the text "No data".
   - **Confirmation standing**: a donut with the roster size in the centre (label "people") and two segments,
     Confirmed and Probation. The legend shows `count · %`.
4. **Data table** (client-side): a search box ("Search employees…"), a **Columns** visibility menu, a sortable
   header, pagination with "Rows per page" (10 / 20 / 30 / 40 / 50, default **30**) and "Page x of y".

**Columns** *(from code; observed headers EMPLOYEE · ROLE · TIMEZONE · PAY TYPE · JOINED · STANDING · STATUS)*

| Column | Content | Sort |
|---|---|---|
| Employee | avatar (photo or initials; greyed when inactive) + name (bold, links to the profile, underline on hover) + email below in muted text | yes |
| Role | badge `ADMIN` (filled) / `EMPLOYEE` (secondary) | — |
| Timezone | IANA name, e.g. `Region/City` or `UTC` | — |
| Pay type | badge "Hourly" (secondary) / "Salaried" (outline) | — |
| Joined | join date, shown `YYYY/MM/DD` | yes |
| Standing | "Probation" badge (attention), or muted "Confirmed YYYY-MM-DD" | — |
| Status | badge "Active" / "Inactive" | — |
| ⋯ | row menu: **View · Edit · Reset password · Delete** *(observed)* | — |

- Rows come in name order from the API. The global search filters the loaded rows on the client.
- *(observed)* Many legacy names carry an employee-code suffix (a name like `Maya Khan-0000`), and some
  emails are on a legacy domain. Both are left over from the import.
- The Columns menu lists the raw accessor keys (`EmploymentType`, `JoinedOn`, `ConfirmedOn`, …) instead of the
  header labels *(observed)*.

**States.** Loading: the table draws skeleton rows, and the tiles compute from an empty list (0s). Empty search:
"No results." No error state: a failed fetch looks like an empty roster.

**Data load.** One request, `GET /attendance/employees?limit=1000`. The whole roster is read at once because the
server loads every row before it paginates. A page-sized limit had silently dropped the newest hire once the
roster passed it *(from code comment)*.

#### 1a. Add / Edit employee dialog

Two panes: a **live profile preview** on the left (280 px, muted background) and the form on the right. The body
scrolls, and the header and footer stay put. Title "Add employee" / "Edit employee". Subtitle "Fill the form; the
profile builds as you go" / "Update roster details — the preview reflects your changes".

**Preview pane.** It shows the following, all updating live as fields change:
- the photo picker (see 1a-photo), the name or "New employee", a role badge, and a Probation / Confirmed badge;
- facts: **Email** ("—" until typed); **Local time**, with a clock icon, refreshed every 30 s, in the selected
  zone with its short city name; **Committed / day** ("8h · default" when blank); **Joined**.

**Fields** *(from code)*

| Field | Control | Default | Validation (paraphrased) | Notes |
|---|---|---|---|---|
| Full name | text, sample-name placeholder | — | required ("Name is required") | |
| Email | email | — | valid email ("Invalid email") | Writes `User.email`. Uniqueness is enforced by the DB only (see pain points). |
| Initial password | password, "At least 8 characters" | — | create only: ≥ 8 chars | Help: "Relay this to the new employee — they must change it at first sign-in." Not rendered on edit; the API rejects a password on PATCH. |
| Role | select: Employee / Admin | Employee | required | Writes `User.role`. |
| Pay type | select: Salaried / Hourly | Salaried | — | `employmentType`. Hourly means pay is computed from logged hours (Paid Hours module). |
| Home timezone | select over a fixed list of 15 IANA zones (Africa, Asia, Europe, the Americas, UTC) | UTC | required ("Timezone is required") | Origin zone for records this person writes. |
| Committed hours / day | number, step 0.5, min 0, placeholder 8 | blank | — | Help: "Blank = org default (8h)". Stored as minutes (`round(h × 60)`), and blank → `null`. |
| Joined on | date picker, max = today | — | required ("Join date is required") | Help: "Required". |
| Confirmed on | date picker | blank | — | Help: "Blank = on probation". |
| Expertise | expertise picker (3c) | [] | ids must exist (API 400 "Unknown expertise id") | Help: what the scheduler and the Gantt's Skill view match against. |
| Active | switch | on | — | Help: "Inactive employees keep their history but leave the active roster." Writes both `Employee.active` and `User.active`. |

Footer: **Cancel** · primary **Add employee** / **Save changes** (shows "Saving…" while submitting).

**Submit sequence** *(from code)*:
1. Create or PATCH the row.
2. Only after that, upload or clear the photo. "Add" has no id to upload against until the create returns.

Toasts: "Employee added" / "Employee updated". On a failure: "Could not add employee" / "Could not save
employee". If the row saved but the photo failed: "<name> saved, but the photo could not be updated".

**1a-photo: photo picker.** A round avatar seat (80 px) with a camera overlay on hover or focus, a spinner while
busy, a "Upload photo" / "Change" link, and a trash button when there is a photo.
- Accepts images only ("Profile pictures must be an image"), up to 5 MB ("That image is over 5 MB"). Both checks
  run on the client and again on the API.
- The preview comes from a data URL.
- In the dialog the file is held until save. On the profile page it uploads at once (toast "Photo updated" /
  "Photo removed" / "Could not update the photo").

#### 1b. Reset password dialog (two steps)

1. **Confirm.** Title "Reset password". Body: the person's current password stops working immediately, and the
   admin gets a temporary one to pass on. A note says a session they are already signed into keeps working until
   it expires. Buttons: Cancel · **Reset password** ("Resetting…").
2. **Reveal.** Title "Password reset". Body: give this to the person; it is shown once, and they must choose
   their own at next sign-in.
   - The temporary password appears in a monospace, select-all box with **Copy** (→ "Copied"; on clipboard
     refusal, toast "Could not copy — select the password and copy it yourself").
   - Button: **Done**.
   - The plaintext is held only while the dialog is open, and is wiped on close.

Error toast: "Could not reset <name>'s password".

#### 1c. Remove employee

A confirm dialog. Title "Remove employee", body "Remove <name>? Their attendance history is retained." Button
"Remove". The row menu calls it **Delete** while the dialog says **Remove**. Toasts: "Employee removed" / "Could not
remove employee".

**Endpoints (Employees)** *(from code; base `/apis/v1`)*

| Method + path | Role | Body / query | Result |
|---|---|---|---|
| `GET /attendance/employees` | ADMIN | `search?` (name or email contains), `active?` (`true`/`false`), `page?`, `limit?` | `{data: EmployeeDto[], pagination{page,limit,total,totalPages}}`, name asc |
| `GET /attendance/employees/options` | any signed in | — | active employees `[{label, value, avatarUrl, timezone, role}]`, used by people pickers app-wide |
| `GET /attendance/employees/:id` | ADMIN | — | `EmployeeDetailDto` (screen 2); 404 "Employee not found" |
| `POST /attendance/employees` | ADMIN | `CreateEmployeeDto` | `EmployeeDto` (201) |
| `PATCH /attendance/employees/:id` | ADMIN | `UpdateEmployeeDto` (all optional, **no password**; an unknown field → 400) | `EmployeeDto`; 404 |
| `DELETE /attendance/employees/:id` | ADMIN | — | 204; 404 |
| `POST /attendance/employees/:id/reset-password` | ADMIN | — | 200 `{temporaryPassword}`; 404 |
| `POST /attendance/employees/:id/photo` | ADMIN | multipart `file` (≤ 5 MB, image) | `EmployeeDto`; 400 "No file uploaded" / "Profile pictures must be an image"; 404 |
| `DELETE /attendance/employees/:id/photo` | ADMIN | — | `EmployeeDto` |

`EmployeeDto` = `{id, name, email, role, joinedOn, confirmedOn, committedDailyMinutes, timezone, active,
avatarUrl, employmentType, expertiseIds[]}`. Dates are `YYYY-MM-DD`, and `avatarUrl` is a public path under
`/uploads/profile-pics/`.

---

### 2. Employee profile — `/employees/[id]`

**Header**: the person's name as the title. Actions: **← Roster** (outline), **Edit** (pencil, opens 1a in edit),
**Reset password** (key, opens 1b), **Remove** (destructive, opens 1c, then returns to `/employees`).

**Identity card** *(observed)*:
- The photo picker (saves on pick), the name (18 px), and three badges: role, Active / Inactive (success /
  secondary), and Probation / Confirmed.
- A 3-column facts grid with small uppercase labels and icons:

  | Fact | Value |
  |---|---|
  | Email | the account email |
  | Timezone | the home zone |
  | Local time | current time in the home zone, or "—" if the zone is invalid |
  | Committed / day | e.g. `8h`, followed by a muted "default" when unset |
  | Joined | the join date |
  | Confirmed | the date, or "Not yet confirmed" |

- An **Expertise** strip of info badges, sorted by name, shown only when the person holds any.

**Rollup tiles** (4):

| Tile | Value | Hint | Bar |
|---|---|---|---|
| Assigned work | `work.total` | "N open · N done" | done / total (green) |
| Time logged | total logged (`Xh Ym`) | "N days · Xh Ym in 30d" | mini area of the monthly trend |
| Attended (30d) | distinct dates with an attendance record in the last 30 days | "Xh Ym · last YYYY-MM-DD", or "no records yet" | days / **22** (fixed) |
| Remaining effort | Σ remaining minutes | "N blocked · of Xh estimated" (or without blocked) | (estimate − remaining) / estimate; warning tone if any blocked |

**Cards** (2 × 2 grid, then full width):
- **Assigned work by state**: a bar list of state → count, count descending. Labels are the enum humanised
  ("Ready for qa"). Empty: "Nothing assigned."
- **Time logged by month**: a bar list for the last 6 months (only months with time), labels `YYYY/MM`, values
  `Xh Ym`. Empty: "No time logged in the last six months."
- **Attendance this year**: a donut of record counts by attendance type (top 5; types use the attendance labels:
  Office, Home, Break, Holiday, the leave kinds). The centre shows the total and "records". Empty: "No attendance
  recorded this year."
- **Projects**: a list of name + project code (uppercase, muted) and "N item(s)" assigned. Empty: "Not a member
  of any project."
- **Recently updated work** (full width): the 10 most recently updated assigned items. Each row has a title link
  to the item page, then `PROJECTCODE · KIND · due YYYY-MM-DD`, and a state badge on the right. Empty: "No work
  items assigned."

**States**: loading → the full-page `ContentLoading`. Error or unknown id → a centred empty state, "Employee not
found" / "This person is no longer on the roster".

**Endpoint**: `GET /attendance/employees/:id` (ADMIN). The response is `{employee, work{total, open, done, blocked,
byState[], estimateMinutes, remainingMinutes}, time{totalMinutes, recentMinutes, daysLogged, firstEntryOn,
lastEntryOn, byMonth[{month, minutes}]}, attendance{recentDays, recentMinutes, lastRecordOn, byType[{type,
count}]}, projects[{id, code, name, active, itemCount}], expertise[names], recentItems[{id, title, kind, state,
projectCode, scheduledEnd}]}`. Mutations as in 1.

---

### 3. Expertise — `/expertise`

**Layout** *(observed)*:
- A page header, "Expertise", with **Add expertise**.
- A muted intro line: these are the skills people can be tagged with. They are assigned from an employee's profile
  or a project's Team dialog. Archiving one stops it being offered, and nobody who holds it loses it.
- A data table with search ("Search expertise…"), Columns, and pagination (default 30).

| Column | Content | Sort |
|---|---|---|
| Expertise | name (muted when archived) | yes |
| People | count of employees holding it | yes |
| Work items | count of work items requiring it | yes |
| Status | **switch** (aria "Active") + badge "Active" / "Archived" | — |
| ⋯ | **Edit · Delete** | — |

- **Switch** → `PATCH {active}`. Toast "<name> restored" / "<name> archived", or the API message.
- **3a Add / Rename dialog**:
  - Title "Add expertise" / "Rename expertise".
  - Subtitle "A skill admins can assign to people — and the scheduler can match work against" / "Everyone and
    everything carrying it shows the new name".
  - One field, **Name** (autofocus, placeholder of sample skill names). Help: "Unique, ignoring case".
    Validation: trimmed, 1–60 chars ("Name is required", "At most 60 characters").
  - Buttons Cancel · Add / Save ("Saving…").
  - On a 409 the dialog stays open, with toast "Expertise already exists: <name>".
  - Success toasts "Expertise added" / "Expertise renamed".
- **3b Delete confirm** (destructive):
  - Title "Delete expertise". Body: "Delete <name>? It is removed from N people and N work items (or 'nobody and
    nothing'). To retire it without that, archive it instead."
  - Toasts "<name> deleted" / "Could not delete expertise".
- **States**: skeleton rows; "No results."
- **Cache**: any write invalidates every cache that draws an expertise name (employees, employee detail, project
  roster and members, Gantt board, work items).

**3c Expertise picker** (shared by 1a and the project Team dialog) *(from code)*:
- The held entries show as removable chips (× "Remove <name>"), muted when archived.
- Below them, a searchable multi-select ("Choose expertise" / "Edit expertise"; compact "Add skills" / "Edit
  skills"; search "Search expertise…"; "No expertise matches.").
- **Offered = active entries ∪ archived entries the person already holds** (labelled "<name> (archived)"). So
  saving never strips an archived skill, and nobody new picks one up.
- With an empty vocabulary it shows "No expertise yet. Add some under Admin → Expertise" with a link.

**Endpoints (Expertise)**

| Method + path | Role | Body | Result |
|---|---|---|---|
| `GET /expertise` | any signed in | — | `[{id, name, active, employeeCount, workItemCount}]`, name-sorted, archived included |
| `POST /expertise` | ADMIN | `{name}` trimmed 1–60 | 201 row (counts 0); 409 "Expertise already exists: X" |
| `PATCH /expertise/:id` | ADMIN | `{name?, active?}` | row with counts; 404 "Expertise not found"; 409 |
| `DELETE /expertise/:id` | ADMIN | — | 204; removes all `EmployeeExpertise` and `WorkItemExpertise` links in one transaction |

---

### 4. Settings — `/settings`

Reached from the **user menu** (avatar → "Settings"). It belongs to no module, so the sidebar shows the
module list ("All modules") *(observed)*. The content is a single column, max width 768 px.

**4.1 Account card** (read-only, from the session `GET /auth/me`): a list of rows, label on the left and value
on the right.

| Row | Source |
|---|---|
| Name | `user.fullName` (employee name, or email when no employee) |
| Email | `user.email` |
| Role | badge of `roles[0]` |
| Home timezone | `user.timezone` |

There is no edit, no change-password link and no theme or notification preference. "—" shows for a missing value.

**4.2 Personal access tokens card**
- **Intro**: let an agent such as Claude Code or Cursor work as you (read the plan, create and update work items,
  log time). For admins it adds "You are an admin, so a token of yours carries admin rights". A token never
  expires; it works until revoked.
- **Create form** (inline): **Token name** input (placeholder like "Claude Code on my laptop", max 128) +
  **Create token**. The button is disabled while the name is blank or the request is pending ("Creating…").
  Error toast "Couldn't create the token" (+ API message).
- **4a Reveal callout** replaces the form after a create (info tint, focus moves to its heading):
  - "<label> is ready", then "This token is shown once and cannot be retrieved later. Copy it now."
  - Buttons **Copy token** and **Done** (Done brings the form back).
  - Two snippets, each with a Copy button:
    - **Claude Code**: `claude mcp add --transport http <app-name> <api-origin>/apis/v1/mcp --header
      "Authorization: Bearer <token>"`.
    - **Cursor — ~/.cursor/mcp.json**: `{"mcpServers": {"<app-name>": {"url": …, "headers": {"Authorization":
      "Bearer <token>"}}}}`.
- **Token list** (newest first): label (bold), then muted `<prefix>… · created YYYY-MM-DD · last used
  YYYY-MM-DD` (or "never used"), and a **Revoke** button.
  - States: "Loading…", "No tokens yet." *(observed)*.
- **4b Revoke confirm**: "Revoke this token?" — "<label>" stops working on its next request, and anything
  configured with it starts failing. This cannot be undone; mint a new one instead. Button "Revoke token". Error
  toast "Couldn't revoke the token".

**Endpoints (Settings)**

| Method + path | Auth | Body | Result |
|---|---|---|---|
| `GET /auth/me` | session | — | `{user{id, employeeId, email, firstName, lastName, fullName, avatar, roles[], timezone, mustChangePassword}, quality{…}, lock}` |
| `GET /api-tokens` | **login JWT only** | — | caller's `[{id, label, tokenPrefix, createdAt, lastUsedAt}]`, newest first |
| `POST /api-tokens` | login JWT only | `{label}` 1–128 | 201 `{…row, token}`: the only time the plaintext travels |
| `DELETE /api-tokens/:id` | login JWT only | — | 204; 404 "Token not found" when not the caller's |
| `POST /apis/v1/mcp` | PAT **or** login JWT | MCP JSON-RPC | tools: whoami, list projects, list/get/create/update/comment work items, log/list/update/delete time entries; 401 "Unknown or revoked token." |

---

## Business rules & computations

**Accounts and roster**
1. **Create** = one transaction:
   - `User{email, passwordHash = bcrypt(password, 10), role, active}`;
   - `Employee{userId, name, joinedOn, confirmedOn?, committedDailyMinutes?, timezone, active,
     employmentType?}`;
   - the expertise links.

   `User.mustChangePassword` defaults to **true**, so the admin-chosen password lasts only until the first sign-in
   (forced change, Module 01) *(from code)*.
2. **Update** writes `email`, `role` and `active` to `User`, and everything else to `Employee`. `active` is written
   to both. `expertiseIds`, when present, **replaces** the whole set (`[]` clears it); when absent, it is left
   alone. Unknown ids give a 400.
3. **Probation** = `confirmedOn` is null **or** later than today (string compare on `YYYY-MM-DD`, in the
   browser's local date). Confirmed = not probation. Used by the tiles, the donut, the Standing column and the
   badges.
4. **Committed minutes / day** = `committedDailyMinutes ?? 480` (org default 8 h). This feeds the required-hours,
   capacity and balance math in other modules (D1).
5. **Region** of a timezone = the first segment of the IANA name, with `America` → "Americas" (`UTC` stays
   "UTC"). The **Timezones** tile counts distinct zones, while its bar shows regions.
6. **Headcount growth** = cumulative count of employees by `joinedOn` year, ascending, all rows regardless of
   `active`.
7. **Inactive** people cannot sign in: login refuses `!user.active` with the generic "invalid email or password".
   A session already open keeps working until its token expires, because the JWT strategy does not re-check
   `active`. The same applies to a **role change** *(from code)*.
8. **Reset password**:
   - Generates **16 chars** from an alphabet without look-alikes (no `0 O 1 l I`).
   - Stores only the bcrypt hash and sets `mustChangePassword = true`.
   - Returns the plaintext once (HTTP 200).
   - Live sessions are not revoked.
9. **Remove** is a hard delete:
   - The photo file is unlinked.
   - The `EmployeeExpertise` and `SprintCapacity` rows are deleted, then the `Employee`, then the `User` (its API
     tokens cascade).
   - Attendance records, time entries, work-item assignments and project memberships are **kept**, but they now
     point at a missing employee: there are no FKs (`relationMode = "prisma"`).
10. **Photo**:
    - The stored name is `uuid + .ext`, never the uploader's filename.
    - Allowed extensions are `.png .jpg .jpeg .webp .gif .avif`, or any `image/*` MIME type, up to 5 MB.
    - A replaced or cleared photo's old file is unlinked.
    - A rejected upload is swept off disk.

**Profile rollups** (all computed on read, server side):
- `work.*` covers the person's assigned, non-deleted work items:
  - total = count; byState = grouped counts, descending;
  - open = items whose state is not in `CLOSED_STATES` (derived from the enum, so a new state counts as open);
  - done = `COMPLETE_STATES`; blocked = state `BLOCKED`;
  - estimate / remaining = Σ `estimateMinutes` / Σ `remainingMinutes`.
- `time.totalMinutes` = Σ `TimeEntry.minutes`. `recentMinutes` sums the same since midnight UTC 30 days ago.
  `daysLogged` = the number of distinct entry dates. `byMonth` = Σ minutes per `YYYY-MM` from the first day of the
  month 5 months back. Months with no time are omitted.
- `attendance.recentDays` = distinct record dates in the last 30 days, **any type** (leave and break included).
  `recentMinutes` = Σ max(0, checkOut − checkIn) over those records. `byType` = counts since 1 January (UTC).
  `lastRecordOn` = the latest record date.
- `projects` = (project memberships ∪ projects where the person has assigned items), sorted by name. `itemCount`
  = that person's assigned items in the project.
- `recentItems` = the top 10 assigned items by `updatedAt` desc, with the project code ("—" if missing).

**Expertise**
- Names are unique **case-insensitively**: a look-up before the write answers 409 instead of letting the unique
  index fail with a 500.
- `active = false` (**archive**) hides the entry from pickers for new assignments. Existing links stay and still
  display.
- **Delete** removes every person and work-item link, then the entry.
- The scheduler matches a task to a person only when the person holds **every** expertise the task requires
  (AND).
- The sprint report can redraw its burndown per expertise (≤ 6 ids). Its "Generate Dev" button needs an
  expertise named like "developer" *(from design doc)*.

**Personal access tokens**
- **Format**: a type prefix + 32 random bytes in base64url.
- **Storage**: only the lowercase sha256 hex of the token (unique index) is stored, with the first **12** chars
  kept as `tokenPrefix` for display.
- **Lifetime**: no expiry, no scopes, no per-user cap. A token *is* the person with their current role, so an
  admin's token is an admin credential.
- `lastUsedAt` is refreshed at most once every **5 minutes** per token.
- **Revoke** = delete the row, owner-scoped: another person's id gives 404.
- **Resolving** a token: an unknown or revoked token, an inactive user, or an orphan row all give 401 with the
  same message.
- The token endpoints accept only the browser login JWT, so **a token cannot mint, list or revoke tokens**.

## Data touched

| Entity | Fields used here |
|---|---|
| `User` | id, email (unique), passwordHash, role (`ADMIN`/`EMPLOYEE`), active, mustChangePassword, createdAt, updatedAt |
| `Employee` | id, userId (unique), name, joinedOn (date), confirmedOn (date?), committedDailyMinutes?, timezone (IANA), active, photoPath?, employmentType (`HOURLY`/`SALARIED`, default SALARIED) |
| `Expertise` | id, name (unique), active |
| `EmployeeExpertise` | (employeeId, expertiseId) PK |
| `WorkItemExpertise` | (workItemId, expertiseId) PK, counted only here |
| `ApiToken` | id, userId → User (cascade), label ≤ 128, tokenHash (unique, 64), tokenPrefix (12), createdAt, lastUsedAt? |
| Read only | `WorkItem` (assigneeId, state, kind, estimateMinutes, remainingMinutes, scheduledEnd, projectId, updatedAt, deletedAt), `TimeEntry` (employeeId, date, minutes), `AttendanceRecord` (employeeId, date, checkIn, checkOut, type), `Project` (code, name, active), `ProjectMember`, `SprintCapacity` (deleted on remove) |

## Pain points in the reference app

1. **Remove vs deactivate is muddled.**
   - The menu says "Delete", the dialog says "Remove", and the copy promises "history is retained".
   - In fact the login and the roster row are destroyed. Attendance, time and assignments stay behind as orphans
     with no name. People-based reports may then show blanks.
   - Deactivation (the switch) is the safe action, but it is buried at the bottom of the edit form.
2. **No filters on the roster.** There is no Active / Inactive, role, pay type, standing or timezone filter, even
   though the API supports `active` and `search`. *(observed)* Inactive people make up a large share of the list,
   mixed with active ones.
3. **Columns menu shows code keys** (`EmploymentType`, `JoinedOn`) *(observed)*.
4. **Inconsistent dates**: `YYYY/MM/DD` in Joined next to `YYYY-MM-DD` in Standing.
5. **Tile semantics**:
   - "Timezones · regions represented" counts zones but draws regions.
   - "Employees" counts inactive people too.
   - The "headcount over time" area ignores leavers.
   - "Attended (30d)" counts leave and break records as attendance and uses a fixed 22-day scale.
6. **Probation** is computed from the browser's date, not the person's or the org's.
7. **The timezone list** is a fixed list of 15 zones. Any other zone cannot be picked, and an existing value
   outside the list shows blank in the select.
8. **Email uniqueness** is enforced by the DB only. A duplicate email surfaces as the generic "Could not add
   employee".
9. **Role and active changes and password resets don't end live sessions.** The UI says so for resets only.
10. **Settings is thin.**
    - There is no self-service password change (only the forced first-login one), no editing of name, timezone or
      photo, and no theme preference.
    - A comment calls the app "dark-only", yet the top bar has a theme toggle *(observed)*.
11. **Tokens.**
    - No expiry or scopes: an admin token is a permanent admin credential.
    - No admin view of who holds tokens.
    - The reveal is lost on a page reload (by design), with no warning before navigating away.
12. **Profile** has no link to the person's time log, attendance or ledger. The four rollups are dead ends.
13. **Expertise**:
    - Row actions are "Edit · Delete", while archiving is a bare switch in the Status column (easy to flip by
      accident, with no undo).
    - There is no description or category.
    - The design doc's "Rename / Archive / Restore" menu was not built.

---

## TIDEMARK

**Placement in the calm pro workspace** (off-white canvas, white cards, ink text, one indigo accent, slim dark
sidebar):
- **People & time** → **People** (`/people`, admin), with each person's profile at `/people/[id]`.
- **Admin** → **Expertise** (`/admin/expertise`).
- **Settings** stays off the sidebar: user menu → "Settings", with tabs **Account · Security · Access tokens ·
  Preferences**.
- Employees see a read-only **My profile** (their own `/people/[id]` view, without admin actions) from the user
  menu.

**What changes**
1. **Deactivate first, delete rarely.**
   - The primary row action is **Deactivate / Reactivate**, with a reason and an effective date. Deactivation
     also ends the person's sessions and tokens.
   - **Delete** is allowed only for a person with no attendance, time or work history. Otherwise the dialog
     explains why and offers Deactivate. History never orphans.
2. **Roster filters**: Status (default **Active**), Role, Pay type, Standing (Probation / Confirmed), Timezone
   region, Expertise. The URL keeps the state. Paging and search run on the server.
3. **Correct tiles**:
   - Active headcount, with joiners and leavers over the last 12 months as a sparkline.
   - Probation, with "confirmations due in 30 days".
   - Regions, labelled as regions.
   - Missing photo or expertise as a data-hygiene hint.
4. **Dates in one format** (org locale) everywhere. Probation is evaluated in the **org timezone**.
5. **Timezone**: a searchable combobox over the full IANA list, grouped by region, with the live local time next to
   each option.
6. **Duplicate email** is checked inline ("An account already uses this email") before submit.
7. **Account changes take effect now**: a role, active or password change revokes refresh tokens for that user.
8. **Profile** becomes a hub:
   - Tiles link to the person's Time log, Attendance, Ledger standing (Module 03) and Work items, each filtered to
     the person.
   - "Attended" counts presence types only (Office / Home), against the person's expected working days from the
     calendar (Module 04).
   - Each tile names its period ("last 30 days", "this year").
9. **Expertise**: the row menu gets **Rename · Archive / Restore · Delete**; the status shows as a badge only; an
   optional description. Archive gives a toast with **Undo**.
10. **Settings**:
    - **Security**: change password (current + new + confirm, ≥ 8), "Sign out other sessions".
    - **Preferences**: theme (system / light / dark), week start.
    - **Access tokens**: optional expiry (30 / 90 days / never), shown on each row with a warning for "never" on
      admin tokens.
    - Admins get a read-only **All tokens** list (owner, prefix, last used) with revoke.
11. The **token prefix** is TIDEMARK's own (e.g. `tmpat_`), and the MCP server name in the snippets is the app's
    slug.

**Kit elements and blocks per screen** (ids from `elements.md`)

| Screen / part | Draws it | Gap ids |
|---|---|---|
| Shell, sidebar groups, user menu | `siteHeader` console sidebar | **B9** |
| People header + Add | `pageHeader` (actions) | — |
| KPI row | `kpi` block → **C17** `kpiCard`/`statGrid` (sparkline, hint, tone) | C17, B2 (`meter` splits for regions) |
| Team by region | **C18** `barList` | C18 |
| Confirmation standing | `chart` (donut) or `meter` splits | B1 / B2 |
| Roster table | `dataTable` + `pagination` + `filters` (active chips) + column picker with labels | **B4**, **B8**, **D16** (saved prefs) |
| Row actions | **C21** `rowActionMenu` | C21 |
| Person cell | `avatar` + text, link to profile | — |
| Add / Edit person | `dialog` + `field`s (kit-drawn form), `combobox` (timezone, searchable), `toggle` (active), live preview with `facts` | B5 |
| Photo seat | **C9** `fileUpload` (image, ≤ 5 MB, staged until create) | C9, **D11** |
| Expertise picker | `combobox` multiple with chips; archived shown only if held | **B5** |
| Reset password reveal | **C24** `secretReveal` (copy, "I've saved it") | C24, **D15** |
| Remove / Deactivate | `dialog` confirm (reason field) | — |
| Profile identity | `card` + `avatar` + `status` badges + `facts` | — |
| Profile rollups | C17 tiles; C18 bar lists; `chart` (monthly bars, type donut) | **D1** (computed views) |
| Projects / recent work | `related` list / `dataTable` (compact) | — |
| Expertise page | `crud` block (`dataTable` + `dialog` with one `field`) + `status` + C21 menu | — |
| Settings account | `card` + `facts` (Account tab, `tabs`) | — |
| Change password | kit form (`field` password ×3) | — |
| Access tokens | inline form + **C24** `secretReveal` with two config snippets + `dataTable` list + confirm `dialog` | C24, **D14** |
| Empty / loading / error | `emptyState`, skeletons, an error card with Retry (new, replacing silent empties) | — |

**Generator fallback (today's manifest)**
- **Entities**:
  - `Employee`: name, timezone, joinedOn, confirmedOn, committedDailyMinutes, employmentType enum, active,
    photoUrl (URL field per D11), a role mirror, and a link to `User`.
  - `Expertise`: name unique, active, description.
  - `EmployeeExpertise` join.
  - `ApiToken`: label, prefix, createdAt, lastUsedAt, expiresAt.
- **Accounts (D15)**:
  - Logins cannot be created by an admin. People join through **invite-only sign-up**: the admin creates the
    Employee with an invite code, and `employeeSignup` checks the code and links the new `User`.
  - Reset password falls back to "regenerate invite".
  - The seed registers employees through scenarios.
- **Probation and standing**: a stored `standing` computed by a workflow step on save (`confirmedOn` null or in the
  future → `PROBATION`). A nightly flip needs **D17**; until then it is recomputed on read in the view.
- **Profile rollups** (D1): approximated with `stat` sums over stored rows (time entries by employee,
  attendance by employee and type, items by assignee and state). The monthly trend uses a `chart` grouped by
  month.
- **Expertise delete with counts**: a `crud` delete guarded by `pre` (`notExists` links) and a message. The
  "delete anyway and unlink" path needs a procedure with `deleteMany` steps.
- **Tokens (D14)**: a list and revoke only. Minting and the one-time reveal (C24) wait for the token capability.
  Until then the Access tokens tab shows an `emptyState` explaining agent access is not yet available.
- **Deactivate**: a workflow transition `ACTIVE → INACTIVE` (and back) on `Employee`, with a reason. Session
  revocation is an API hook outside the manifest.

## Open questions

1. Should TIDEMARK keep **hard delete** at all, or only deactivate (plus a purge tool for test rows)?
2. Is **committed hours / day** per person still needed once the calendar's expected hours exist (Module 04)?
   Which wins when both are set?
3. **Probation length**: the reference stores only a confirmation date. Should TIDEMARK add a default probation
   period (e.g. join + N months) to suggest `confirmedOn` and drive "confirmations due"?
4. Should employees **edit their own** timezone or photo from Settings, or stay admin-managed?
5. **Tokens**: are scopes (read-only vs write) wanted, and should admin tokens require an expiry?
6. Does expertise need **levels** (e.g. working / strong) or categories, given the scheduler's AND-match rule?
