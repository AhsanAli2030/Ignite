# Attendance Module — Design Spec

**Goal:** Port the attendance feature from `workplace-central-cc` into an installable/removable **module** (`modctl`), mirroring the eCommerce full-stack module. Attendance-core = employee roster + attendance records + working-day calendar.

**Status:** design approved (decisions below). Next: `writing-plans`.

**Source:** `workplace-central-cc/apps/{web,api}` (same golden-template stack — identical `apiClient`, TanStack Query, shadcn ui, data-table, zod). **Target:** this repo's chassis (`template/` module superset → installs into `apps/`).

---

## 1. Decisions (locked)

| # | Decision | Resolution |
|---|---|---|
| D1 | Scope | Records + Employees + Calendar. **Drop** the source's "attended ≥ logged" invariant (it reaches into a separate `time-log`/`TimeEntry` module — out of scope). |
| D2 | Roles | Map source `EMPLOYEE` → chassis `USER`. No new role; `roles` pin is empty. |
| D3 | Per-user scoping | Non-admins see **their own** records. Resolve `employeeId` **in-module** (look up `Employee` by `@CurrentUser().id`) — **no chassis auth change**. |
| D4 | Employee ↔ User | **Link to existing users.** `Employee.userId` → an existing chassis `User`; the admin Users table stays the only place users are minted. The employee form picks a user; attendance never creates/deletes auth Users. |
| D5 | Charts/common/combobox | Delivered as **shared libraries** (grows the catalog): populate `charts`, add `common` (PageHeader/StatTile), add `combobox` to `ui`. `lib/time.ts` ships with the module. |

---

## 2. What it is (UX)

A single `/attendance` page (`AttendanceContent`), admin-aware:

- **Header**: title + a Records / By-day view toggle + a "New" dropdown (Single record · Quick entry · Bulk entry [admin]).
- **Filters**: Employee combobox (admin only), Type select, From/To dates, "Invalid only" toggle, Clear.
- **Summary**: 4 stat tiles (Records, Worked hours, Days, Invalid) with sparklines; two charts (Worked-hours-by-day column chart, Type-split donut).
- **Table**: records DataTable, or a "By day" aggregate (per-employee-per-day office/home/break/leave totals).
- **Dialogs**: single record create/edit, Quick entry, Bulk entry (admin), delete confirm.
- **Roles**: admins manage all employees + see everyone's records + bulk entry; non-admins see/enter only their own.

Employees and Calendar are admin management surfaces (roster CRUD; working-day/holiday calendar).

---

## 3. Data model

New Prisma file `api/prisma/schema/attendance.prisma` (models keep their exact source names + fields — **no `@@map`**, so `attendance.sql.ts`'s raw `AttendanceRecord`/`checkIn`/`checkOut` references stay valid):

```prisma
model Employee {
  id                    String    @id @default(cuid())
  userId                String    @unique
  user                  User      @relation(fields: [userId], references: [id])
  name                  String
  joinedOn              DateTime? @db.Date
  confirmedOn           DateTime? @db.Date
  committedDailyMinutes Int?
  timezone              String
  active                Boolean   @default(true)
  attendanceRecords     AttendanceRecord[]
  @@index([userId])
}

enum AttendanceType { OFFICE HOME BREAK HOLIDAY LEAVE_FULL LEAVE_HALF LEAVE_SHORT PROBATION_LEAVE_FULL PROBATION_LEAVE_HALF PROBATION_LEAVE_SHORT }

model AttendanceRecord {
  id          String         @id @default(cuid())
  employeeId  String
  employee    Employee       @relation(fields: [employeeId], references: [id], onDelete: Cascade)
  date        DateTime       @db.Date
  checkIn     DateTime
  checkOut    DateTime
  type        AttendanceType
  description String?        @db.Text
  originTz    String
  createdById String
  updatedById String?
  createdAt   DateTime       @default(now())
  updatedAt   DateTime       @updatedAt
  @@index([employeeId, date])
  @@index([date])
}

model CalendarDay {
  date            DateTime @id @db.Date
  isWorkingDay    Boolean
  expectedMinutes Int?
  holidayName     String?
  updatedById     String
  updatedAt       DateTime @updatedAt
}
```

**identity pin** adds the back-relation to `auth.prisma`: `employee Employee?` on `model User`. `createdById`/`updatedById` stay denormalized `String` audit ids (no relation), matching source. Adds an `onDelete: Cascade` from Employee→records (source had none; safe and tidy for the demo).

---

## 4. Module shape

### 4.1 Manifest — `template/modules/attendance.config.ts`

```ts
{
  name: 'attendance',
  description: 'Employee roster, attendance records, and the working-day calendar.',
  uses: ['ui', 'data-table', 'charts', 'common'],  // ui/form (shadcn primitive) is part of ui; the forms shared lib is not needed
  files: [
    'web/src/app/(app)/attendance/**',
    'web/src/components/attendance/**',
    'web/src/lib/attendance/**',
    'web/src/lib/time.ts',
    'api/src/attendance/**',
    'api/prisma/schema/attendance.prisma',
    'api/prisma/seed-attendance.ts',
  ],
  pins: {
    identity:   [{ schema: 'api/prisma/schema/auth.prisma', model: 'User', field: 'employee', type: 'Employee?', comment: 'attendance profile' }],
    apiModules: [{ name: 'AttendanceModule', from: './attendance/attendance.module' }],
    nav:        [{ export: 'attendanceNav', from: '@/components/attendance/attendance.nav', into: 'moduleNav' }],
    seed:       [{ name: 'seedAttendance', from: './seed-attendance', call: 'await seedAttendance(prisma);' }],
    prune:      ["DELETE FROM User WHERE email LIKE '%@attendance.demo'"],  // remove seed-created demo employee-users
    roles: [], env: [],
  },
}
```

### 4.2 File layout (source → target)

Per the eCommerce module: `api/src/attendance/**` (drop source's `modules/` layer), components **kebab-cased**, `(dashboard)`→`(app)`.

| Source | Target |
|---|---|
| `app/(dashboard)/attendance/page.tsx` | `web/src/app/(app)/attendance/page.tsx` |
| `components/attendance/*` (12 files) | `web/src/components/attendance/*` (Pascal→kebab; `.columns.ts`, `derive.ts`, `.service.ts`, `use-attendance.ts` keep names) |
| *(new)* | `web/src/components/attendance/attendance.nav.ts` (nav pin) |
| `lib/attendance/schemas.ts` | `web/src/lib/attendance/schemas.ts` |
| `lib/time.ts` | `web/src/lib/time.ts` (ships with module) |
| `api/src/modules/attendance/**` | `api/src/attendance/**` (module, compute, sql, records/employees/calendar controllers+services+dto) |
| `prisma` attendance models | `api/prisma/schema/attendance.prisma` |
| seed (attendance parts) | `api/prisma/seed-attendance.ts` (`seedAttendance(prisma)`) |
| `*.spec.ts` | omit (CLAUDE.md: skip tests) |

---

## 5. Shared-library changes (grows the catalog)

| Lib | Change |
|---|---|
| **`ui`** | Add `combobox.tsx` (straight copy; `command` + `popover` already present). Additive to the `ui` lib. |
| **`charts`** | Populate: port `ColumnChart, DonutChart, MiniArea, ProgressBar, Gauge, BarList, SplitBar` → `template/web/src/components/charts/**`. Update `template/shared/charts/shared.config.ts` files to include `web/src/components/charts/**`. |
| **`common`** (NEW lib) | Create `template/shared/common/shared.config.ts` (`deps:['ui']`, files `web/src/components/common/**`) covering `PageHeader`, `StatTile` (+ existing `ConfirmDialog`). Verify whether the chassis itself references `common`; if so add `'common'` to `chassis.config.ts` `uses` so GC never collects it. |

**Required tooling change (prerequisite):** `ensureShared` currently skips a lib whose target dir already exists, so a *grown* lib (e.g. `combobox` added to `ui`, new files in `charts`/`common`) won't reach `apps/`. Change `ensureShared` to **sync missing files within a present lib** (copy any lib file absent from `apps/`), not just copy absent whole libs. GC is unaffected (whole-lib removal by reference count is unchanged; additive files in a kept lib simply persist). This is the attendance analogue of the DB-skip guard chat surfaced.

`lib/time.ts` is **module-owned** (in `files`), copied on install / deleted on remove — promote to a shared lib only when a second module needs it.

---

## 6. Backend adaptation

- **Mount**: `AttendanceModule` → `app.module.ts imports[]` (the apiModules pin). Drop `imports:[PrismaModule]` from the module (chassis `PrismaModule` is global). Rewrite import paths to chassis layout (`../../common/…`, `../../prisma/prisma.service`).
- **Guards**: remove per-controller `@UseGuards(JwtAuthGuard…)` — the chassis has **global** JWT+roles guards. Keep `@Roles('ADMIN')` on: EmployeesController (class), Calendar `PATCH`, Records `POST /bulk`. Everything else is authed-by-default.
- **Scoping (D3)**: rewrite `RecordsService.scopeOf(user)` — for non-admins, resolve `employeeId` via `prisma.employee.findUnique({ where: { userId: user.id } })` (was `user.employeeId` from the principal). Create/edit for non-admins **ignores any client `employeeId`** and uses the resolved one (server-authoritative → fixes the source's `user.id===employee.id` assumption).
- **Drop time-log coupling (D1)**: remove the `dayLogged()` / `prisma.timeEntry.aggregate` path and its 409 ("attended ≥ logged") clause from `records.service.ts`. Fold the pure helpers (`findOverlap`, `attendedMinutes`, `Segment`) into `attendance.compute.ts`; drop the `TimeEntry` reference.
- **Employees (D4)**: `EmployeesService.create` accepts an existing `userId` + profile fields → creates `Employee` only (no `User` create). `delete` removes the `Employee` only (never the `User`). Add `GET attendance/employees/available-users` (or reuse the admin users list) so the form can pick chassis Users without an employee yet.
- Raw SQL (`attendance.sql.ts`, one `$queryRaw` in records.service): MySQL `TIMESTAMPDIFF` (target is MySQL `app_db`) — unchanged.

---

## 7. Frontend adaptation

- **~As-is**: `attendance.service.ts`, `use-attendance.ts`, `derive.ts`, columns, most dialogs, `AttendanceContent`, `ByDayView` — all resolve against the chassis (`apiClient`, TanStack Query, `useAuthStore`, `data-table`, `charts`, `common`, `useModal`).
- **EmployeeFormDialog (D4)**: replace the email/password identity fields with a **user picker** (Combobox of available chassis Users) → sets `userId`; keep employment fields (name, timezone, joinedOn, confirmedOn, committedDailyMinutes, active).
- **currentEmployeeId (D3)**: non-admin create/edit dialogs hide the employee picker; the server infers the employee. Remove the `currentEmployeeId = user.id` assumption.
- **roleSchema**: `z.enum(['ADMIN','EMPLOYEE'])` → `['ADMIN','USER']` wherever it appears (schemas + any role checks).
- **nav pin** `attendance.nav.ts`: `attendanceNav: NavSection` — section "Attendance" with items Records (`/attendance`), Employees, Calendar (admin-gated via `roles`), mirroring `ecommerce.nav.ts`.

---

## 8. Seed — `seed-attendance.ts`

`seedAttendance(prisma)` (idempotent, mirrors `seedEcommerce`): upsert a small demo roster — reuse `admin@codecraft.dev` + `sam@codecraft.dev` as employees, plus ~3 demo employee-users with emails under `@attendance.demo` (role `USER`) — then Employee profiles, ~150 AttendanceRecords across a fixed month, and a CalendarDay row per day. The `@attendance.demo` suffix is what the **prune** removes on uninstall (keeps admin/sam). Dates are fixed (no `Date.now()` in the module; deterministic demo).

---

## 9. Risks / verify-during-implementation

- **Charts transitive deps**: the 7 wrappers use `recharts` + CSS vars `--chart-1..4`. Verify `recharts` is in `apps/web` deps (eCommerce used it; it may have been the only consumer) — add if missing. Confirm `--chart-*` vars exist in the chassis theme.
- **`common` chassis reference**: confirm whether the chassis (e.g. admin Users table) imports `@/components/common/*`; set `chassis.config.ts uses` accordingly so `common` isn't GC'd while the chassis needs it.
- **`ensureShared` per-file sync** (§5) must land before install, or `combobox`/charts won't reach `apps/`.
- **DTO stack**: standard `class-validator`/`class-transformer`/`@nestjs/swagger` — confirm present in `apps/api` (they are, used by eCommerce).
- **Employee.name vs User name**: `Employee.name` is a separate roster field; default it from the linked user's name in the form, but keep the column (UI uses `employeeName`).

---

## 10. Acceptance

Installed via `bun run module:install attendance`:
- `:3001/apis/v1/attendance/records` → 200 (paginated); `/employees` → 200 (admin); `/calendar` → 200. Non-admin session sees only its own records.
- Browser `/attendance` renders: filters, stat tiles + charts, records table, By-day view; dialogs create/edit/bulk work; nav shows an **Attendance** section.
- `app_db` gains `Employee`, `AttendanceRecord`, `CalendarDay`; `User.employee` relation present; seed data loaded.
- Coexists with any other installed module (chat).

Removed via `bun run module:remove attendance`:
- Reverts all pins, deletes the attendance files, drops the 3 tables (`--accept-data-loss`), prune clears `@attendance.demo` users, GC collects `charts`/`common` iff unreferenced. `git diff` on the pinned files is byte-clean. Chassis + chat untouched; `tsc` clean.
