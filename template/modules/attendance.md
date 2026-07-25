# Attendance module

Employee roster + attendance records + working-day calendar. Full-stack, like
eCommerce: Prisma models, a NestJS module, a seed, and an identity pin — not a
UI-only module like chat. Install into an app that already has the chassis.

## Install / remove

```bash
bun run module:install attendance
bun run module:remove attendance
```

`install` resolves the shared libs (`ui`, `data-table`, `charts`, `common`),
copies the files below, applies the 4 pins, then runs
`prisma generate → db push → seed` in `apps/api`. `remove` reverts the pins,
deletes the files, drops the 3 tables, and prunes seed-created demo users.

## Copy

`rsync -a` these from `template/` → `apps/` (paths are identical):

| Path (under `apps/`) | Role |
|---|---|
| `web/src/app/(app)/attendance/**` | pages — records (`/attendance`), employees, calendar |
| `web/src/components/attendance/**` | columns, dialogs (record/quick-entry/bulk-entry/employee-form), `attendance-content`/`by-day` view, `derive.ts`, `attendance.service.ts`, `use-attendance.ts`, `attendance.nav.ts` |
| `web/src/lib/attendance/**` | zod schemas |
| `web/src/lib/time.ts` | timezone/date helpers — module-owned (not a shared lib; promote only if a second module needs it) |
| `api/src/attendance/**` | `AttendanceModule` + records/employees/calendar controllers, services, dto, `attendance.compute.ts`, `attendance.sql.ts` |
| `api/src/common/pagination.ts` | pagination helper the attendance services import — **not** under `api/src/attendance/**` and not present in `apps/` yet, so the manifest ships it explicitly |
| `api/prisma/schema/attendance.prisma` | `Employee`, `AttendanceRecord` (+ `AttendanceType` enum), `CalendarDay` models |
| `api/prisma/seed-attendance.ts` | `seedAttendance(prisma)` — demo roster + records + calendar |

## Connect pins

**1. Identity (tight FK)** — add the back-relation to the `User` model in
`apps/api/prisma/schema/auth.prisma`:
```prisma
  employee Employee? // attendance profile
```

**2. API mount** — in `apps/api/src/app.module.ts`:
```ts
import { AttendanceModule } from "./attendance/attendance.module";
// add AttendanceModule to the imports array:
imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule, AuthModule, AttendanceModule],
```

**3. Nav mount** — in `apps/web/src/config/modules.registry.ts`:
```ts
import { attendanceNav } from '@/components/attendance/attendance.nav';

export const moduleNav: NavSection[] = [ADMIN_SECTION, attendanceNav];
```

**4. Seed (optional demo data)** — in `apps/api/prisma/seed.ts`:
```ts
import { seedAttendance } from "./seed-attendance";
// at the end of main(), after users are seeded:
await seedAttendance(prisma);
```

Roles/config pins: none (uses ADMIN/USER; no env vars). Non-admin scoping
(a user sees only their own records) is resolved **in-module** by looking up
`Employee` from `@CurrentUser().id` — no chassis auth change.

## Migrate
```bash
bun --cwd apps/api prisma:generate && bun --cwd apps/api prisma:push && bun --cwd apps/api prisma:seed
```

## Verify
`:3001/apis/v1/attendance/records` → 200 (paginated); `/employees` → 200
(admin); `/calendar` → 200. Browser `:3000`: an **Attendance** section appears
in the sidebar; `/attendance`, `/attendance/employees`, `/attendance/calendar`
render with data from `app_db` (filters, stat tiles + charts, records table,
By-day view; create/edit/bulk-entry dialogs work). Install was only
**copy + 4 pins + migrate**.

## Remove
1. Delete `apps/web/src/app/(app)/attendance/`, `apps/web/src/components/attendance/`,
   `apps/web/src/lib/attendance/`, `apps/web/src/lib/time.ts`,
   `apps/api/src/attendance/`, `apps/api/src/common/pagination.ts`,
   `apps/api/prisma/schema/attendance.prisma`, `apps/api/prisma/seed-attendance.ts`.
2. Revert the pins: remove the `employee Employee?` line from `User`; remove
   `AttendanceModule` from `app.module.ts`; drop `attendanceNav` from
   `modules.registry.ts`; remove the `seedAttendance` call from `seed.ts`.
3. `bun --cwd apps/api prisma:generate && prisma:push` (drops `Employee`,
   `AttendanceRecord`, `CalendarDay`). Prune the seed-created employee-users:
   `DELETE FROM app_db.User WHERE email LIKE '%@attendance.demo';`
4. GC collects `charts`/`common` iff nothing else references them (the chassis
   itself uses `common`, so it stays). Verify: `:3001/apis/v1/attendance/records`
   → 404; `tsc --noEmit` clean; the app runs at chassis-only (+ any other
   installed module, e.g. chat).

## Uses (shared libraries)

`ui`, `data-table`, `charts`, `common` — resolved transitively by `modctl`
before the module's own files are copied.

## Backing & promotion

This module is already full-stack (not a mock-backed UI module like chat):
records, employees, and the calendar are real Prisma models served by
`AttendanceModule`. The one design constraint worth keeping in mind on
promotion/extension is **D4** — `Employee.userId` links to an *existing*
chassis `User`; attendance never creates or deletes auth Users itself, so the
admin Users table stays the single place identities are minted. The drop-in
surface is exactly the 4 pins above (identity + apiModules + nav + seed);
everything else is copy-only.
