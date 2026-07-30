# Attendance Status & Policy Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Compute a daily attendance status (Present/Absent/Late/Half-Day/On Leave/Holiday/Weekly-Off) plus worked/overtime minutes per employee per day, exposed via one new endpoint, extending the existing hand-built `attendance` module.

**Architecture:** A pure computation function (`attendance.status.ts`, sibling to the existing `attendance.compute.ts`) takes plain data in and returns a result — no I/O. A new `status/` sub-resource (controller/service/dto) fetches the inputs (Shift, CalendarDay, AttendanceRecord, LeaveRequest) and calls the pure function once per employee-day. Two new Prisma models (`Shift`, `LeaveRequest`) support it.

**Tech Stack:** NestJS, Prisma (MySQL), class-validator DTOs — all matching the existing `attendance` module exactly. No new dependencies.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-07-30-attendance-status-engine-design.md` — every task below implements a decision (D1–D10) from it; read it first if anything here is ambiguous.
- Per `CLAUDE.md`: **no TDD / per-step test files** in this repo — tasks below write complete code directly and verify it by running it (via the self-check script and real `curl` calls against the running dev server), not a red/green unit-test cycle.
- Branch: `feature/attendance-status-engine` (already checked out — do not switch back to `CodeCraft-v2`, which was reset to match `origin/CodeCraft-v2`).
- After `prisma db push`, restart the dev servers to pick up schema/Prisma-client changes (per this repo's own convention).

---

### Task 1: Extract shared employee-scoping helpers

**Files:**
- Create: `apps/api/src/attendance/attendance.scope.ts`
- Modify: `apps/api/src/attendance/records/records.service.ts`

**Interfaces:**
- Produces: `employeeIdFor(prisma: PrismaService, user: AuthUser): Promise<string | null>`, `filterScope(prisma: PrismaService, user: AuthUser): Promise<string | undefined>`, `writeScope(prisma: PrismaService, user: AuthUser, dtoEmployeeId?: string): Promise<string>` — consumed by Task 6's `status.service.ts` and by the modified `records.service.ts`.

`records.service.ts` currently has these as three private methods (`employeeIdFor`, `filterScope`, `writeScope`) doing exactly this. Task 6 needs the identical logic for the new status endpoint — extracting now avoids duplicating it, per this task's own DRY requirement.

- [ ] **Step 1: Create the shared helper file**

```ts
// apps/api/src/attendance/attendance.scope.ts
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';

/** Resolve the caller's own employeeId (the chassis principal carries only id+role). */
export async function employeeIdFor(prisma: PrismaService, user: AuthUser): Promise<string | null> {
  const emp = await prisma.employee.findUnique({ where: { userId: user.id }, select: { id: true } });
  return emp?.id ?? null;
}

/** Read/authorize scope: admins → undefined (org-wide); non-admins → their own employeeId, or a
 * sentinel that matches nothing (never collapse a non-admin to org-wide). */
export async function filterScope(prisma: PrismaService, user: AuthUser): Promise<string | undefined> {
  if (user.role === 'ADMIN') return undefined;
  return (await employeeIdFor(prisma, user)) ?? '__none__';
}

/** Write scope: admins target the client-supplied employeeId; non-admins are forced to their own
 * (any client value is ignored). Server-authoritative. */
export async function writeScope(prisma: PrismaService, user: AuthUser, dtoEmployeeId?: string): Promise<string> {
  if (user.role !== 'ADMIN') {
    const own = await employeeIdFor(prisma, user);
    if (!own) throw new ForbiddenException('Not permitted');
    return own;
  }
  if (!dtoEmployeeId) throw new BadRequestException('employeeId is required');
  return dtoEmployeeId;
}
```

- [ ] **Step 2: Remove the three private methods from `records.service.ts` and delegate to the new imports**

In `apps/api/src/attendance/records/records.service.ts`:
- Add `import { employeeIdFor, filterScope, writeScope } from '../attendance.scope';` near the top.
- Delete the three private methods `employeeIdFor`, `filterScope`, `writeScope` (currently around lines 30–53).
- Replace every internal call site: `this.employeeIdFor(user)` → `employeeIdFor(this.prisma, user)`; `this.filterScope(user)` → `filterScope(this.prisma, user)`; `this.writeScope(user, dto.employeeId)` → `writeScope(this.prisma, user, dto.employeeId)`. There are call sites in `list`, `create`, `update`, and `remove`.

- [ ] **Step 3: Verify it still compiles and behaves identically**

Run: `bun --cwd apps/api tsc --noEmit`
Expected: no errors.

Then, with the dev server running (`bun run dev`), log in as `sam@codecraft.dev` / `attendance123` and confirm `GET /apis/v1/attendance/records` still returns only Sam's own records (unchanged behavior — this step only moved code, it didn't change logic).

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/attendance/attendance.scope.ts apps/api/src/attendance/records/records.service.ts
git commit -m "refactor(attendance): extract shared employee-scoping helpers"
```

---

### Task 2: Add `Shift` and `LeaveRequest` to the Prisma schema

**Files:**
- Modify: `apps/api/prisma/schema/attendance.prisma`

**Interfaces:**
- Produces: Prisma models `Shift` (id, name, startTime, endTime, graceMinutes, halfDayThresholdMinutes, minimumMinutes, isOvernight, active, employees) and `LeaveRequest` (id, employeeId, employee, startDate, endDate, reason, createdById, createdAt); `Employee.shiftId`/`Employee.shift`/`Employee.leaveRequests` — consumed by Task 6's `status.service.ts` and Task 7's seed.

- [ ] **Step 1: Add the two models and the `Employee` relation fields**

In `apps/api/prisma/schema/attendance.prisma`, add `shiftId`/`shift`/`leaveRequests` to the existing `Employee` model:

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
  shiftId               String?
  shift                 Shift?    @relation(fields: [shiftId], references: [id])
  leaveRequests         LeaveRequest[]
  @@index([userId])
}
```

Append the two new models at the end of the file:

```prisma
model Shift {
  id                      String     @id @default(cuid())
  name                    String
  startTime               DateTime   @db.Time(0)
  endTime                 DateTime   @db.Time(0)
  graceMinutes            Int        @default(0)
  halfDayThresholdMinutes Int
  minimumMinutes          Int
  isOvernight             Boolean    @default(false)
  active                  Boolean    @default(true)
  employees               Employee[]
}

model LeaveRequest {
  id          String   @id @default(cuid())
  employeeId  String
  employee    Employee @relation(fields: [employeeId], references: [id], onDelete: Cascade)
  startDate   DateTime @db.Date
  endDate     DateTime @db.Date
  reason      String?  @db.Text
  createdById String?
  createdAt   DateTime @default(now())
  @@index([employeeId, startDate, endDate])
}
```

- [ ] **Step 2: Generate the client and push the schema**

Run: `bun --cwd apps/api prisma:generate && bun --cwd apps/api prisma:push`
Expected: `Your database is now in sync with your Prisma schema` — no data-loss prompt (these are purely additive: two new tables, one new nullable column).

- [ ] **Step 3: Verify the client picked up the new models**

Run: `bun --cwd apps/api tsc --noEmit`
Expected: no errors (confirms `PrismaClient` now exposes `prisma.shift` and `prisma.leaveRequest`, used by later tasks).

- [ ] **Step 4: Commit**

```bash
git add apps/api/prisma/schema/attendance.prisma
git commit -m "feat(attendance): add Shift and LeaveRequest models"
```

---

### Task 3: Add `leaveMinutes()` to the existing compute helpers

**Files:**
- Modify: `apps/api/src/attendance/attendance.compute.ts`

**Interfaces:**
- Consumes: existing `Segment`, `bucketOf`, `workedMinutes` (all already in this file).
- Produces: `leaveMinutes(records: Segment[]): number` — consumed by Task 4's `attendance.status.ts` (D10).

- [ ] **Step 1: Add the function, directly below the existing `attendedMinutes`**

```ts
/** Leave = LEAVE_FULL/HALF/SHORT + PROBATION_LEAVE_* buckets only (D10) — the
 *  complement of attendedMinutes' office+home filter, same shape. */
export function leaveMinutes(records: Segment[]): number {
  return records
    .filter((r) => bucketOf(r.type) === 'leave')
    .reduce((s, r) => s + workedMinutes(r.checkIn, r.checkOut), 0);
}
```

- [ ] **Step 2: Verify it compiles**

Run: `bun --cwd apps/api tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/attendance/attendance.compute.ts
git commit -m "feat(attendance): add leaveMinutes helper"
```

---

### Task 4: Write the pure status computation function

**Files:**
- Create: `apps/api/src/attendance/attendance.status.ts`

**Interfaces:**
- Consumes: `Segment`, `attendedMinutes`, `leaveMinutes` from `./attendance.compute` (Task 3).
- Produces: `DailyStatus`, `ShiftPolicy`, `DailyStatusInput`, `DailyStatusResult`, `computeDailyStatus(input: DailyStatusInput): DailyStatusResult` — consumed by Task 5's self-check and Task 6's `status.service.ts`.

- [ ] **Step 1: Write the full file**

```ts
// apps/api/src/attendance/attendance.status.ts
import { attendedMinutes, leaveMinutes, Segment } from './attendance.compute';

export type DailyStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'HALF_DAY' | 'ON_LEAVE' | 'HOLIDAY' | 'WEEKLY_OFF';

/** Only the time-of-day portion of `startTime`/`endTime` is meaningful (Prisma `@db.Time(0)`
 *  values carry an arbitrary date part). Compared directly against `AttendanceRecord.checkIn`'s
 *  UTC hour/minute, matching the existing frozen contract in records.service.ts: check-in times
 *  store the origin-local wall clock AS the UTC portion, so no timezone conversion is needed here
 *  either — both sides are "local wall clock labeled UTC" already. */
export interface ShiftPolicy {
  startTime: Date;
  endTime: Date;
  graceMinutes: number;
  halfDayThresholdMinutes: number;
  minimumMinutes: number;
}

export interface DailyStatusInput {
  /** The calendar day being evaluated (UTC-midnight `Date`, matching `CalendarDay.date`/`AttendanceRecord.date`). */
  queryDate: Date;
  calendarDay?: { isWorkingDay: boolean; holidayName: string | null };
  shift?: ShiftPolicy;
  /** No-shift fallback (D8). */
  committedDailyMinutes: number | null;
  /** That day's AttendanceRecord rows for one employee. */
  records: Segment[];
  /** Covers `queryDate` in the new LeaveRequest table (D1). */
  onApprovedLeave: boolean;
  /** Wall-clock at query time, for the D7 cutoff check. */
  now: Date;
}

export interface DailyStatusResult {
  status: DailyStatus | null;
  pending: boolean;
  workedMinutes: number;
  overtimeMinutes: number;
  dataQuality?: 'no-shift-configured';
}

const DEFAULT_REQUIRED_MINUTES = 480; // matches attendance.compute.ts's requiredMinutes() fallback
const MS_PER_MINUTE = 60_000;

function timeOfDayMinutes(t: Date): number {
  return t.getUTCHours() * 60 + t.getUTCMinutes();
}

/** Cutoff instant for `queryDate` (D7): shift end + grace, or end-of-day with no shift.
 *  Overnight shifts (`isOvernight`) are treated as same-day here — full cross-midnight
 *  attribution is out of scope for this pass (PRD's own Phase 2 item, FR-025). */
function cutoffInstant(queryDate: Date, shift?: ShiftPolicy): Date {
  const minutesOfDay = shift ? timeOfDayMinutes(shift.endTime) + shift.graceMinutes : 24 * 60;
  return new Date(queryDate.getTime() + minutesOfDay * MS_PER_MINUTE);
}

function requiredMinutesFor(shift: ShiftPolicy | undefined, committedDailyMinutes: number | null): number {
  return shift ? shift.minimumMinutes : committedDailyMinutes ?? DEFAULT_REQUIRED_MINUTES;
}

function finish(status: DailyStatus, records: Segment[], shift: ShiftPolicy | undefined, committedDailyMinutes: number | null): DailyStatusResult {
  const worked = attendedMinutes(records);
  const required = requiredMinutesFor(shift, committedDailyMinutes);
  return { status, pending: false, workedMinutes: worked, overtimeMinutes: Math.max(0, worked - required) };
}

export function computeDailyStatus(input: DailyStatusInput): DailyStatusResult {
  const { queryDate, calendarDay, shift, committedDailyMinutes, records, onApprovedLeave, now } = input;

  // 1. Holiday. 2. Weekly-Off. Records that day, if any, still count toward workedMinutes.
  if (calendarDay?.holidayName) return finish('HOLIDAY', records, shift, committedDailyMinutes);
  if (calendarDay && !calendarDay.isWorkingDay) return finish('WEEKLY_OFF', records, shift, committedDailyMinutes);

  if (records.length === 0) {
    // 3. On Leave via the new LeaveRequest table, with no records that day.
    if (onApprovedLeave) return finish('ON_LEAVE', records, shift, committedDailyMinutes);
    // 4/5. Cutoff-gated Absent.
    const cutoff = cutoffInstant(queryDate, shift);
    if (now.getTime() < cutoff.getTime()) {
      return { status: null, pending: true, workedMinutes: 0, overtimeMinutes: 0 };
    }
    return finish('ABSENT', records, shift, committedDailyMinutes);
  }

  // 6. Has records. D10: a pure leave day recorded via LEAVE_FULL/etc. takes priority.
  const worked = attendedMinutes(records);
  const leave = leaveMinutes(records);
  if (worked === 0 && leave > 0) return finish('ON_LEAVE', records, shift, committedDailyMinutes);

  const required = requiredMinutesFor(shift, committedDailyMinutes);
  const overtimeMinutes = Math.max(0, worked - required);

  if (!shift) {
    const status: DailyStatus = worked >= required ? 'PRESENT' : 'HALF_DAY';
    return { status, pending: false, workedMinutes: worked, overtimeMinutes, dataQuality: 'no-shift-configured' };
  }

  const earliestCheckIn = records.reduce((min, r) => (r.checkIn.getTime() < min.getTime() ? r.checkIn : min), records[0].checkIn);
  const arrivalMinutes = timeOfDayMinutes(earliestCheckIn);
  const shiftStartMinutes = timeOfDayMinutes(shift.startTime);

  if (arrivalMinutes > shiftStartMinutes + shift.graceMinutes) {
    return { status: 'LATE', pending: false, workedMinutes: worked, overtimeMinutes };
  }
  if (worked < shift.halfDayThresholdMinutes) {
    return { status: 'HALF_DAY', pending: false, workedMinutes: worked, overtimeMinutes };
  }
  return { status: 'PRESENT', pending: false, workedMinutes: worked, overtimeMinutes };
}
```

- [ ] **Step 2: Verify it compiles**

Run: `bun --cwd apps/api tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/attendance/attendance.status.ts
git commit -m "feat(attendance): pure daily status computation function"
```

---

### Task 5: Self-check script for the precedence table

**Files:**
- Create: `apps/api/src/attendance/attendance.status.selfcheck.ts`

**Interfaces:**
- Consumes: `computeDailyStatus`, `DailyStatusInput` from `./attendance.status` (Task 4).

One small scenario script (D9) — not a test framework, run manually with `bun run`, asserts via a thrown `Error` on mismatch so a failure is loud and unambiguous.

- [ ] **Step 1: Write the full file**

```ts
// apps/api/src/attendance/attendance.status.selfcheck.ts
// Run manually: `bun run apps/api/src/attendance/attendance.status.selfcheck.ts`
// Not a test suite (CLAUDE.md: skip tests) — one runnable check for this file's branching logic.
import { computeDailyStatus, DailyStatusInput } from './attendance.status';

const DAY = new Date('2026-07-20T00:00:00.000Z'); // a Monday
const NOW_LATE = new Date('2026-07-20T23:00:00.000Z'); // well past any shift's cutoff that day
const SHIFT = { startTime: new Date('1970-01-01T09:00:00.000Z'), endTime: new Date('1970-01-01T17:30:00.000Z'), graceMinutes: 10, halfDayThresholdMinutes: 240, minimumMinutes: 480 };

function seg(checkIn: string, checkOut: string, type: string) {
  return { checkIn: new Date(`2026-07-20T${checkIn}:00.000Z`), checkOut: new Date(`2026-07-20T${checkOut}:00.000Z`), type: type as never };
}

function base(overrides: Partial<DailyStatusInput>): DailyStatusInput {
  return {
    queryDate: DAY,
    calendarDay: { isWorkingDay: true, holidayName: null },
    shift: SHIFT,
    committedDailyMinutes: 480,
    records: [],
    onApprovedLeave: false,
    now: NOW_LATE,
    ...overrides,
  };
}

const cases: { name: string; input: DailyStatusInput; expectStatus: string | null; expectPending?: boolean }[] = [
  { name: 'Holiday overrides everything, even with a punch', input: base({ calendarDay: { isWorkingDay: false, holidayName: "Founder's Day" }, records: [seg('09:00', '17:00', 'OFFICE')] }), expectStatus: 'HOLIDAY' },
  { name: 'Weekly-off, no holiday', input: base({ calendarDay: { isWorkingDay: false, holidayName: null } }), expectStatus: 'WEEKLY_OFF' },
  { name: 'On leave via LeaveRequest table, no records', input: base({ onApprovedLeave: true }), expectStatus: 'ON_LEAVE' },
  { name: 'No records, cutoff passed → Absent', input: base({}), expectStatus: 'ABSENT' },
  { name: 'No records, cutoff not yet passed → pending', input: base({ now: new Date('2026-07-20T08:00:00.000Z') }), expectStatus: null, expectPending: true },
  { name: 'Pure LEAVE_FULL record → On Leave, not Half-Day (D10)', input: base({ records: [seg('09:00', '17:00', 'LEAVE_FULL')] }), expectStatus: 'ON_LEAVE' },
  { name: 'Late arrival beyond grace', input: base({ records: [seg('09:25', '17:30', 'OFFICE')] }), expectStatus: 'LATE' },
  { name: 'On time, short day → Half-Day', input: base({ records: [seg('09:00', '12:00', 'OFFICE')] }), expectStatus: 'HALF_DAY' },
  { name: 'On time, full day → Present', input: base({ records: [seg('09:05', '17:30', 'OFFICE')] }), expectStatus: 'PRESENT' },
  { name: 'No shift configured, meets committedDailyMinutes → Present, flagged', input: base({ shift: undefined, records: [seg('09:00', '17:00', 'OFFICE')] }), expectStatus: 'PRESENT' },
];

let failures = 0;
for (const c of cases) {
  const result = computeDailyStatus(c.input);
  const ok = result.status === c.expectStatus && (c.expectPending ?? false) === result.pending;
  console.log(`${ok ? 'PASS' : 'FAIL'} — ${c.name} (got status=${result.status}, pending=${result.pending})`);
  if (!ok) failures += 1;
}

if (failures > 0) {
  throw new Error(`${failures}/${cases.length} scenario(s) failed`);
}
console.log(`All ${cases.length} scenarios passed.`);
```

- [ ] **Step 2: Run it**

Run: `bun run apps/api/src/attendance/attendance.status.selfcheck.ts`
Expected: `PASS` on every line, ending with `All 10 scenarios passed.` If anything fails, fix `attendance.status.ts` (Task 4) — do not edit the scenario to match wrong behavior.

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/attendance/attendance.status.selfcheck.ts
git commit -m "test(attendance): self-check script for daily status precedence"
```

---

### Task 6: Status endpoint (DTO, service, controller) + module registration

**Files:**
- Create: `apps/api/src/attendance/status/dto/status.dto.ts`
- Create: `apps/api/src/attendance/status/status.service.ts`
- Create: `apps/api/src/attendance/status/status.controller.ts`
- Modify: `apps/api/src/attendance/attendance.module.ts`

**Interfaces:**
- Consumes: `filterScope` (Task 1), `computeDailyStatus`/`DailyStatusResult` (Task 4), `Segment` (existing `attendance.compute.ts`), `AuthUser`/`CurrentUser` (existing `common/decorators/current-user.decorator`).
- Produces: `GET /apis/v1/attendance/status?employeeId=&from=&to=` → `DailyStatusRow[]`.

- [ ] **Step 1: Write the DTO**

```ts
// apps/api/src/attendance/status/dto/status.dto.ts
import { IsOptional, IsString, Matches } from 'class-validator';

export class QueryStatusDto {
  @IsOptional() @IsString() employeeId?: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) from!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) to!: string;
}
```

- [ ] **Step 2: Write the service**

```ts
// apps/api/src/attendance/status/status.service.ts
import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { filterScope } from '../attendance.scope';
import { computeDailyStatus, DailyStatusResult } from '../attendance.status';
import { Segment } from '../attendance.compute';
import { QueryStatusDto } from './dto/status.dto';

export interface DailyStatusRow extends DailyStatusResult {
  employeeId: string;
  date: string;
}

@Injectable()
export class StatusService {
  constructor(private prisma: PrismaService) {}

  async list(user: AuthUser, query: QueryStatusDto): Promise<DailyStatusRow[]> {
    const from = new Date(`${query.from}T00:00:00.000Z`);
    const to = new Date(`${query.to}T00:00:00.000Z`);
    if (from.getTime() > to.getTime()) throw new BadRequestException('`from` must not be after `to`');

    const scopeEmployeeId = await filterScope(this.prisma, user);
    const employeeId = scopeEmployeeId ?? query.employeeId;

    const employees = await this.prisma.employee.findMany({
      where: employeeId ? { id: employeeId } : undefined,
      include: { shift: true },
    });
    const employeeIds = employees.map((e) => e.id);

    const [calendarDays, records, leaves] = await Promise.all([
      this.prisma.calendarDay.findMany({ where: { date: { gte: from, lte: to } } }),
      this.prisma.attendanceRecord.findMany({ where: { employeeId: { in: employeeIds }, date: { gte: from, lte: to } } }),
      this.prisma.leaveRequest.findMany({ where: { employeeId: { in: employeeIds }, startDate: { lte: to }, endDate: { gte: from } } }),
    ]);

    const calendarByDate = new Map(calendarDays.map((c) => [c.date.toISOString().slice(0, 10), c]));
    const now = new Date();
    const rows: DailyStatusRow[] = [];

    for (const employee of employees) {
      for (let d = new Date(from); d.getTime() <= to.getTime(); d.setUTCDate(d.getUTCDate() + 1)) {
        const dateKey = d.toISOString().slice(0, 10);
        const queryDate = new Date(d);
        const calendarDay = calendarByDate.get(dateKey);
        const dayRecords: Segment[] = records
          .filter((r) => r.employeeId === employee.id && r.date.toISOString().slice(0, 10) === dateKey)
          .map((r) => ({ checkIn: r.checkIn, checkOut: r.checkOut, type: r.type }));
        const onApprovedLeave = leaves.some(
          (l) => l.employeeId === employee.id && l.startDate.getTime() <= queryDate.getTime() && l.endDate.getTime() >= queryDate.getTime(),
        );

        const result = computeDailyStatus({
          queryDate,
          calendarDay: calendarDay ? { isWorkingDay: calendarDay.isWorkingDay, holidayName: calendarDay.holidayName } : undefined,
          shift: employee.shift
            ? {
                startTime: employee.shift.startTime,
                endTime: employee.shift.endTime,
                graceMinutes: employee.shift.graceMinutes,
                halfDayThresholdMinutes: employee.shift.halfDayThresholdMinutes,
                minimumMinutes: employee.shift.minimumMinutes,
              }
            : undefined,
          committedDailyMinutes: employee.committedDailyMinutes,
          records: dayRecords,
          onApprovedLeave,
          now,
        });

        rows.push({ ...result, employeeId: employee.id, date: dateKey });
      }
    }

    return rows;
  }
}
```

- [ ] **Step 3: Write the controller**

```ts
// apps/api/src/attendance/status/status.controller.ts
import { Controller, Get, Query } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { StatusService } from './status.service';
import { QueryStatusDto } from './dto/status.dto';

@Controller('attendance/status')
export class StatusController {
  constructor(private status: StatusService) {}

  @Get() list(@CurrentUser() user: AuthUser, @Query() query: QueryStatusDto) {
    return this.status.list(user, query);
  }
}
```

- [ ] **Step 4: Register both in the module**

In `apps/api/src/attendance/attendance.module.ts`, add the imports and register in `controllers`/`providers`:

```ts
import { Module } from '@nestjs/common';
import { EmployeesController } from './employees/employees.controller';
import { EmployeesService } from './employees/employees.service';
import { RecordsController } from './records/records.controller';
import { RecordsService } from './records/records.service';
import { CalendarController } from './calendar/calendar.controller';
import { CalendarService } from './calendar/calendar.service';
import { StatusController } from './status/status.controller';
import { StatusService } from './status/status.service';

@Module({
  controllers: [EmployeesController, RecordsController, CalendarController, StatusController],
  providers: [EmployeesService, RecordsService, CalendarService, StatusService],
})
export class AttendanceModule {}
```

- [ ] **Step 5: Verify it compiles and boots**

Run: `bun --cwd apps/api tsc --noEmit`
Expected: no errors.

Restart `bun run dev`; expected in the API log: `Mapped {/apis/v1/attendance/status, GET} route`.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/attendance/status apps/api/src/attendance/attendance.module.ts
git commit -m "feat(attendance): status endpoint (GET /attendance/status)"
```

---

### Task 7: Seed data — Shifts and a LeaveRequest row

**Files:**
- Modify: `apps/api/prisma/seed-attendance.ts`

**Interfaces:**
- Consumes: `employeeIdByKey` map already built in `seedAttendance()`.

Gives the new endpoint real data to exercise: two employees on a shift (Late/Half-Day/Present all reachable), the rest with no shift (exercises the `no-shift-configured` fallback, an already-acknowledged spec risk, deliberately not hidden), and one `LeaveRequest` row on dates after the existing record window (exercises the On-Leave-via-table path distinct from the existing On-Leave-via-`LEAVE_FULL`-record path).

- [ ] **Step 1: Add shift creation and employee assignment**

In `apps/api/prisma/seed-attendance.ts`, inside `seedAttendance()`, immediately after the `for (const r of roster) { ... }` loop that builds `employeeIdByKey` (i.e., right after the closing `}` of that loop, before `const employeeIds = [...employeeIdByKey.values()];`), add:

```ts
  const dayShift = await prisma.shift.upsert({
    where: { id: "seed-day-shift" },
    update: {
      name: "Day Shift",
      startTime: new Date("1970-01-01T09:00:00.000Z"),
      endTime: new Date("1970-01-01T17:30:00.000Z"),
      graceMinutes: 10,
      halfDayThresholdMinutes: 240,
      minimumMinutes: 480,
    },
    create: {
      id: "seed-day-shift",
      name: "Day Shift",
      startTime: new Date("1970-01-01T09:00:00.000Z"),
      endTime: new Date("1970-01-01T17:30:00.000Z"),
      graceMinutes: 10,
      halfDayThresholdMinutes: 240,
      minimumMinutes: 480,
    },
  });

  // priya + marcus get a real shift; admin/sam/elena stay shift-less to
  // exercise the no-shift-configured fallback (an acknowledged spec risk,
  // deliberately not hidden by giving everyone a shift).
  for (const key of ["priya", "marcus"]) {
    await prisma.employee.update({ where: { id: employeeIdByKey.get(key)! }, data: { shiftId: dayShift.id } });
  }

  // A LeaveRequest on dates after the existing record window (07-22/23) — no
  // AttendanceRecord rows exist for elena on those dates, so this exercises
  // "On Leave via the LeaveRequest table" distinctly from the existing
  // LEAVE_FULL-record days already in buildRecords().
  await prisma.leaveRequest.deleteMany({ where: { employeeId: employeeIdByKey.get("elena")! } });
  await prisma.leaveRequest.create({
    data: {
      employeeId: employeeIdByKey.get("elena")!,
      startDate: new Date("2026-07-22"),
      endDate: new Date("2026-07-23"),
      reason: "Personal time",
      createdById: userIdByKey.get("admin")!,
    },
  });
```

- [ ] **Step 2: Re-run the seed**

Run: `bun --cwd apps/api prisma:seed`
Expected: existing `Seeded attendance: 5 employees, ...` line still prints (unchanged); no errors from the new `Shift`/`LeaveRequest` calls.

- [ ] **Step 3: Commit**

```bash
git add apps/api/prisma/seed-attendance.ts
git commit -m "feat(attendance): seed a Day Shift assignment and a LeaveRequest row"
```

---

### Task 8: Manual verification against the running app

**Files:** none (verification only).

- [ ] **Step 1: Restart the dev servers**

Run: `bun run dev` (stop any prior instance first).

- [ ] **Step 2: Log in and fetch status for a shift-having employee**

```bash
curl -s -c /tmp/cookies.txt -X POST http://localhost:3001/apis/v1/auth/login \
  -H "Content-Type: application/json" -d '{"email":"admin@codecraft.dev","password":"admin123"}' -o /dev/null -w "login: %{http_code}\n"

# priya's employeeId — get it from GET /attendance/employees, or query the DB directly.
curl -s -b /tmp/cookies.txt "http://localhost:3001/apis/v1/attendance/status?employeeId=<priya-id>&from=2026-07-13&to=2026-07-24" | python3 -m json.tool
```

Expected in the output: `2026-07-14` → `HOLIDAY`; `2026-07-18`/`2026-07-19` (Sat/Sun) → `WEEKLY_OFF`; working days in range with a normal punch → `PRESENT` or `LATE` or `HALF_DAY` depending on the seed's mode-cycling; `2026-07-22`–`2026-07-23` → `ABSENT` for priya (no leave assigned to her) but `ON_LEAVE` when queried for elena's id over the same range.

- [ ] **Step 3: Confirm non-admin scoping**

```bash
curl -s -c /tmp/cookies-sam.txt -X POST http://localhost:3001/apis/v1/auth/login \
  -H "Content-Type: application/json" -d '{"email":"sam@codecraft.dev","password":"attendance123"}' -o /dev/null -w "login: %{http_code}\n"
curl -s -b /tmp/cookies-sam.txt "http://localhost:3001/apis/v1/attendance/status?employeeId=<priya-id>&from=2026-07-13&to=2026-07-14"
```

Expected: results for Sam's own employeeId regardless of the `employeeId` query param passed (matches Task 1's `filterScope` guarantee) — not Priya's data.

- [ ] **Step 4: Confirm the `no-shift-configured` fallback**

```bash
curl -s -b /tmp/cookies.txt "http://localhost:3001/apis/v1/attendance/status?employeeId=<elena-id>&from=2026-07-13&to=2026-07-13"
```

Expected: `dataQuality: "no-shift-configured"` present (Elena has no shift assigned), status still `PRESENT`/`HALF_DAY` based on `committedDailyMinutes`.

No commit for this task — it's verification only, not a code change.

---

## Self-Review

**Spec coverage:** D1 (LeaveRequest table) → Task 2. D2 (on-demand compute) → Task 4 (no stored table, no job). D3 (policy on Shift) → Task 2. D4 (overtime surfaced, unapproved) → Task 4's `overtimeMinutes`, no approval field anywhere. D5 (module placement) → Tasks 4/6 (sibling files, `status/` subfolder, no new NestJS module). D6/D10 (precedence) → Task 4, exercised by Task 5. D7 (cutoff) → Task 4's `cutoffInstant`. D8 (no-shift fallback) → Task 4 + Task 7 (deliberately leaves 3 employees shift-less) + Task 8 Step 4. D9 (self-check) → Task 5. Endpoint contract (§4) → Task 6. Acceptance criteria (§6) → covered across Tasks 5 (precedence via synthetic scenarios) and 8 (real seeded data + scoping).

**Placeholder scan:** no TBD/TODO; every step has complete code or an exact command.

**Type consistency:** `DailyStatusResult` (Task 4) is used identically in Task 5 (`computeDailyStatus` return) and Task 6 (`DailyStatusRow extends DailyStatusResult`) — same field names (`status`, `pending`, `workedMinutes`, `overtimeMinutes`, `dataQuality`) throughout. `ShiftPolicy` (Task 4) matches the object literal built from `employee.shift` in Task 6's service exactly (`startTime`/`endTime`/`graceMinutes`/`halfDayThresholdMinutes`/`minimumMinutes`). `filterScope`/`writeScope`/`employeeIdFor` (Task 1) keep their exact original signatures, just moved and given an explicit `prisma` parameter — Task 6 imports `filterScope` only (the status endpoint is read-only, no `writeScope` needed).
