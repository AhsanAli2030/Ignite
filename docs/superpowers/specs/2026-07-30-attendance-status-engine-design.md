# Attendance Status & Policy Engine — Design Spec

**Goal:** Close the gap identified against the Employee Attendance Management Web Application PRD (v1.1): the installed `attendance` module records punches but never computes a daily status (Present/Absent/Late/Half-Day/On Leave/Holiday/Weekly-Off) or worked/overtime totals. This spec covers the first of six sub-projects needed to reach the PRD; the others are listed in §0 for context and sequencing, not designed here.

**Status:** implemented (see Revision below). Branch: `feature/attendance-status-engine`.

**Revision (implementation pivot, same day):** per user direction ("leverage the system — do not hand-write what the generator could produce"), D5's "extend the attendance module in place" was replaced by a split: the generator itself was upgraded (three changes: optional-date null-guard fix; a new `time` field type; **external relations**, breaking the Identity Wall), and `Shift` + `LeaveRequest` were then **generated** as the `workforce` module (`template/modules/workforce.def.ts`) — full CRUD API + UI for free — with only the genuinely bespoke parts hand-written: the pure status computation (`attendance.status.ts`), the scoped `status/` endpoint, and the extracted scope helpers. `Employee.shiftId` is a relation-less scalar in attendance.prisma (a real `@relation` would need a back-ref on the generated Shift model, which regen would wipe); the LeaveRequest→Employee back-ref lives in attendance.prisma via the new external-relation identity pin. §2's hand-authored model sketches are superseded by the generated `workforce.prisma` (equivalent shapes plus audit columns; the composite index became the FK index).

**Context:** two PRD passes and a live generator-capability trial preceded this spec (see `docs/` findings surfaced in-session — not separately filed). Headline conclusions that shape every decision below: (a) the `modctl` generator cannot relate a generated entity to `User`/`Employee` at all (`validateDef` rejects it), so anything needing "which employee" is hand-authored, following the existing `attendance` module's own pattern; (b) generated CRUD has no workflow/transition enforcement and no audit depth beyond a last-writer stamp — irrelevant here since this sub-project is pure computation, not a workflow, but binding on sub-projects C/D/F later.

---

## 0. The six sub-projects (sequencing context)

| # | Sub-project | Depends on | Status |
|---|---|---|---|
| B | **Attendance status & policy engine** (this spec) | — | designing now |
| A | Punch-flow redesign (open/close clock-in) + org hierarchy (manager/department/location) | — | deferred; not needed by B |
| C | Correction/regularization workflow + overtime approval | B | deferred |
| D | Leave management (full submit/approve workflow, half-day granularity) | B (extends the minimal `LeaveRequest` table added here) | deferred |
| E | Dashboards, exception queue, notifications | C, D | deferred |
| F | Reporting, payroll export, pay-period lock, audit log, CSV import/export, admin org-structure UI, session timeout | B (payroll export needs computed status) | deferred |

B was chosen to go first (ahead of A) because it's the PRD's centerpiece and nothing else can be validated end-to-end without it; the org-hierarchy/punch-flow pieces in A aren't inputs to status computation.

---

## 1. Decisions (locked)

| # | Decision | Resolution |
|---|---|---|
| D1 | Leave dependency | Add a **minimal** `LeaveRequest` table now (full-day date ranges only, no status/approval workflow) so status computation is correct from day one, rather than shipping leave-blind and reprocessing later. Sub-project D adds the real submit/approve workflow and half-day granularity on top of this same table. |
| D2 | Compute model | **On-demand.** A pure function derives status from Shift + policy + `CalendarDay` + `AttendanceRecord` + `LeaveRequest` each time it's queried. No stored status table, no batch job. |
| D3 | Policy granularity | One policy lives on `Shift` (grace period, half-day threshold, minimum minutes). No separate `Policy` entity. |
| D4 | Overtime approval | Computed and surfaced by this engine (overtime minutes), but left unapproved — the approval action is sub-project C's manager-approval workflow, reused rather than duplicated. |
| D5 | Module placement | Extend the existing `attendance` module in place: new `Shift`/`LeaveRequest` models in `attendance.prisma`, a new pure `attendance.status.ts` (sibling to `attendance.compute.ts`), a new `status/` sub-resource (controller/service/dto) mirroring `records/`, `employees/`, `calendar/`. No new NestJS module. |
| D6 | Status precedence | Holiday &gt; Weekly-Off &gt; On-Leave &gt; (cutoff-gated) Absent &gt; Late/Half-Day/Present from punches. See §3. |
| D7 | Daily cutoff | No separate cutoff config field. Cutoff = `Shift.endTime + Shift.graceMinutes` on the queried date, evaluated against wall-clock time at query time. Past dates: always resolved. Today, before that time: returns `pending: true` rather than a premature Absent. Employees with no shift: cutoff is "end of calendar day" (midnight) as a conservative fallback. |
| D8 | No-shift fallback | An employee with no `shiftId` falls back to `Employee.committedDailyMinutes` for required-minutes; Late/Half-Day cannot be determined (no start time to compare against) — the result carries `dataQuality: 'no-shift-configured'` instead of guessing. |
| D9 | Self-check | One small scenario-based script (not a test suite, no framework) exercising the precedence table in §3, committed alongside the function per this session's "leave one runnable check for non-trivial branching logic" convention. Not wired into CI; run manually. |

---

## 2. Data model

Additions to `apps/api/prisma/schema/attendance.prisma` (existing `Employee`/`AttendanceRecord`/`CalendarDay` unchanged):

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
```

`Employee` gains:
```prisma
  shiftId String?
  shift   Shift?  @relation(fields: [shiftId], references: [id])
```

Minimal leave table (D1) — intentionally narrower than the full PRD FR-051 (no half-day, no status/workflow):
```prisma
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
Every row here is implicitly "approved" — there is no `status` column yet. Sub-project D adds one (`PENDING`/`APPROVED`/`REJECTED`) plus a half-day flag in an additive migration; nothing here needs to change shape to support that later, only grow.

`@db.Time(0)` is a real time-of-day Prisma type — worth noting because the generator-capability trial found no honest way to express "time of day" in the 9-type generator vocabulary. Hand-authoring isn't bound by that limit.

---

## 3. Status computation (`attendance.status.ts`)

Pure function, no I/O, mirrors the existing `attendance.compute.ts` (`workedMinutes`, `bucketOf`, `attendedMinutes` are reused, not duplicated):

```ts
export type DailyStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'HALF_DAY' | 'ON_LEAVE' | 'HOLIDAY' | 'WEEKLY_OFF';

export interface DailyStatusInput {
  date: Date;
  calendarDay?: { isWorkingDay: boolean; holidayName: string | null };
  shift?: { startTime: Date; endTime: Date; graceMinutes: number; halfDayThresholdMinutes: number; minimumMinutes: number };
  committedDailyMinutes: number | null; // no-shift fallback (D8)
  records: Segment[];                  // that day's AttendanceRecord rows; `Segment` is the existing type from attendance.compute.ts, reused not redefined
  onApprovedLeave: boolean;             // covers the date in LeaveRequest
  now: Date;                           // wall-clock at query time, for the D7 cutoff check
}

export interface DailyStatusResult {
  status: DailyStatus | null;  // null only when pending
  pending: boolean;
  workedMinutes: number;
  overtimeMinutes: number;
  dataQuality?: 'no-shift-configured';
}
```

**D10 (amendment, found while file-mapping for the plan):** leave is *already* representable today via `AttendanceRecord` rows typed `LEAVE_FULL`/`LEAVE_HALF`/`LEAVE_SHORT`/`PROBATION_LEAVE_*` — the existing `bucketOf()` classifies all of these as bucket `'leave'`, distinct from `'office'`/`'home'`/`'break'`. This predates and is independent of the new `LeaveRequest` table (D1), which represents a forward-looking request/approval, not a retroactively-entered record. Both must count as leave. Precedence, evaluated in order:

1. `calendarDay.holidayName` set → **Holiday**. Records that day, if any, still contribute to `workedMinutes` underneath — the status label doesn't discard the underlying data.
2. `calendarDay.isWorkingDay === false` and no holiday → **Weekly-Off**.
3. No `AttendanceRecord` rows that day, and `onApprovedLeave` (from the new `LeaveRequest` table) → **On Leave**.
4. No `AttendanceRecord` rows, no approved leave, cutoff not yet passed (D7) → `pending: true`, `status: null`.
5. No `AttendanceRecord` rows, no approved leave, cutoff passed → **Absent**.
6. Has `AttendanceRecord` rows that day → compute `workedMinutes` via the existing `attendedMinutes()` helper (`'office'`/`'home'` buckets only) and `leaveMinutes` the same way but filtered to bucket `'leave'` (D10). `overtimeMinutes = max(0, workedMinutes - minimumMinutes)` (unapproved, D4). Then:
   - `workedMinutes === 0` and `leaveMinutes > 0` (a pure leave day entered as records, e.g. `LEAVE_FULL`) → **On Leave**. This takes priority over the branches below — a day with zero attended minutes is never labeled Half-Day just because a leave-typed record happens to exist.
   - Otherwise (some worked minutes, whether or not `leaveMinutes` is also &gt; 0 — a half-day-leave-plus-partial-work day resolves purely on worked minutes, which already produces the right label; pro-rating required-minutes down for the leave portion is a refinement left for sub-project D, not attempted here):
     - No shift configured → required minutes = `committedDailyMinutes ?? 480` (the same 480-minute/8-hour default `attendance.compute.ts`'s existing `requiredMinutes()` already uses, kept consistent rather than inventing a second default). **Present** if `workedMinutes` meets that; else **Half-Day**; `dataQuality: 'no-shift-configured'`; Late is never reported in this branch (no start time to compare against).
     - Shift configured: let `earliestCheckIn` = the minimum `checkIn` across that day's `records` (the day's first arrival, regardless of how many in/out segments follow). `earliestCheckIn > shiftStart + graceMinutes` → **Late**; else `workedMinutes < halfDayThresholdMinutes` → **Half-Day**; else **Present**.

---

## 4. API surface

`GET /apis/v1/attendance/status?employeeId=&from=&to=`

- New `status/status.controller.ts` + `status.service.ts` + `dto/status.dto.ts`, folder-siblings of `records/`, `employees/`, `calendar/`.
- Reuses `filterScope`/`writeScope` verbatim from `records.service.ts` (non-admins forced to their own `employeeId`; admins may pass any).
- Returns one `DailyStatusResult` (plus the date) per day in `[from, to]`.
- Errors: `from > to` → 400; not found/not permitted → the same 403/404 shape `records.controller.ts` already uses.

---

## 5. Risks / verify-during-implementation

- **Policy-change retroactivity.** Because computation is on-demand (D2) and always reads the *current* `Shift` row, editing a shift's grace period today changes the computed status for *past* dates too when queried — which conflicts with the PRD's "policy changes apply prospectively only, never recalculate locked periods" (FR-035/046). There is no pay-period lock yet (that's sub-project F). Accepted as a **known, temporary gap** until F exists to snapshot/freeze; not solved here to avoid building policy-versioning machinery before anything needs it.
- **Leave + work on the same day.** A day that's partially worked and partially on leave (D10: a mixed `LEAVE_HALF` + `OFFICE` day, already present in the seed data) resolves purely on worked minutes against the shift's thresholds — it is not pro-rated down for the leave portion, so it may land as Half-Day when a more precise system would say "half-day, and the other half was approved leave specifically." Sub-project D's half-day leave support may want to revisit this, not just add a column.
- **Query cost at scale.** On-demand computation over a wide date range × many employees (HR's org-wide dashboard, sub-project E) is N×M joins per request. Fine at the PRD's stated scale (NFR-02: ~3,000 employees); worth revisiting only if it's actually slow.
- **`no-shift-configured` employees.** Until every employee has a shift assigned (sub-project A's rollout concern, not this spec's), a meaningful fraction of results may carry the degraded flag. Acceptable for now since it's surfaced, not hidden.

---

## 6. Acceptance

- `GET /apis/v1/attendance/status?employeeId=&from=&to=` returns a correct status for each date in the existing seeded attendance data, matching the precedence table in §3 by inspection: a holiday day → Holiday even if punched; a weekly-off day → Weekly-Off; a full `LEAVE_FULL`/`PROBATION_LEAVE_FULL` day (seed mode 0) → On Leave, not Half-Day; a half-leave-plus-office day (seed mode 5) → Half-Day or Present per worked minutes; a late punch beyond grace → Late; a day with neither records nor approved leave, in the past → Absent; today, before cutoff, no records → `pending: true`.
- Non-admin requests are scoped to their own `employeeId` regardless of the query param (same guarantee `records.service.ts` already provides).
- `Shift` and `LeaveRequest` migrate cleanly via `prisma db push` alongside the existing three models; no changes to `Employee`/`AttendanceRecord`/`CalendarDay` shapes beyond the new `shiftId` column.
- The self-check script (D9) runs and passes for every row in the precedence table.
