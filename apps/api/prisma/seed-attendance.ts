/**
 * Attendance demo data — employee roster, attendance records, and the
 * working-day calendar. Adapted from workplace-central-cc's seed (attendance
 * portion only; payout/adjustment/time-log are out of scope — spec D1).
 *
 * Idempotent: admin/sam are upserted as Employees on top of the auth Users
 * the main seed already created; the ~3 `@attendance.demo` employee-users are
 * upserted by email (bcrypt password). AttendanceRecord/CalendarDay rows are
 * deleted (scoped to this seed's employees / date range) and recreated each
 * run. All dates are fixed strings in July 2026 — no `Date.now()`.
 */
import { PrismaClient, Role, AttendanceType } from "@prisma/client";
import * as bcrypt from "bcryptjs";

interface RosterEmployee {
  key: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  joinedOn: string;
  confirmedOn: string | null;
  committedDailyMinutes: number | null;
  timezone: string;
}

// admin/sam already exist (main seed.ts) and keep their own passwords — the
// User upsert below never touches passwordHash/role for an existing row.
// The 3 `@attendance.demo` accounts are net-new; that suffix is what the
// module's uninstall prune (`DELETE FROM User WHERE email LIKE '%@attendance.demo'`)
// removes, so admin/sam deliberately do NOT use it.
const roster: RosterEmployee[] = [
  { key: "admin", email: "admin@codecraft.dev", firstName: "Alex", lastName: "Morgan", role: Role.ADMIN, joinedOn: "2023-02-01", confirmedOn: "2023-05-01", committedDailyMinutes: null, timezone: "America/Los_Angeles" },
  { key: "sam", email: "sam@codecraft.dev", firstName: "Sam", lastName: "Rivera", role: Role.USER, joinedOn: "2024-06-01", confirmedOn: "2024-09-01", committedDailyMinutes: 480, timezone: "America/New_York" },
  { key: "priya", email: "priya.sharma@attendance.demo", firstName: "Priya", lastName: "Sharma", role: Role.USER, joinedOn: "2023-08-20", confirmedOn: "2023-11-20", committedDailyMinutes: 480, timezone: "Asia/Kolkata" },
  { key: "marcus", email: "marcus.chen@attendance.demo", firstName: "Marcus", lastName: "Chen", role: Role.USER, joinedOn: "2026-06-01", confirmedOn: null, committedDailyMinutes: 480, timezone: "Australia/Sydney" },
  { key: "elena", email: "elena.popescu@attendance.demo", firstName: "Elena", lastName: "Popescu", role: Role.USER, joinedOn: "2022-11-15", confirmedOn: "2023-02-15", committedDailyMinutes: 480, timezone: "Europe/Bucharest" },
];

// Records span fixed working days Jul 1 → Jul 21, 2026 (15 weekdays × 5
// employees × ~2 records/day ≈ 150, +1 deliberately-invalid record below).
const RECORDS_START = "2026-07-01";
const RECORDS_END = "2026-07-21";
// Calendar covers the full month regardless of the (narrower) records window.
const CALENDAR_START = "2026-07-01";
const CALENDAR_END = "2026-07-31";
const HOLIDAY_DATE = "2026-07-14"; // Founder's Day

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function iso(date: string, hhmm: string): string {
  return `${date}T${hhmm}:00.000Z`;
}

/** Working days (Mon–Fri) in [start, end] inclusive, as YYYY-MM-DD (UTC, deterministic). */
function workingDays(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = new Date(`${start}T00:00:00.000Z`); d <= new Date(`${end}T00:00:00.000Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

// Coarse per-employee probation flag (mirrors source): unconfirmed, or
// confirmed suspiciously close to the records window, still counts as probation.
function onProbation(r: RosterEmployee): boolean {
  return !r.confirmedOn || r.confirmedOn > "2026-07-19";
}

function leaveType(base: "FULL" | "HALF" | "SHORT", r: RosterEmployee): AttendanceType {
  return (onProbation(r) ? `PROBATION_LEAVE_${base}` : `LEAVE_${base}`) as AttendanceType;
}

interface RecordSeed {
  employeeId: string;
  date: string;
  checkIn: string;
  checkOut: string;
  type: AttendanceType;
  description: string | null;
  originTz: string;
  createdById: string;
}

/** ported from makeRecords() in the source fixtures — same mode-cycling shape. */
function buildRecords(employeeIdByKey: Map<string, string>, userIdByKey: Map<string, string>): RecordSeed[] {
  const days = workingDays(RECORDS_START, RECORDS_END);
  const records: RecordSeed[] = [];

  const add = (r: RosterEmployee, date: string, checkIn: string, checkOut: string, type: AttendanceType, description: string | null) => {
    records.push({
      employeeId: employeeIdByKey.get(r.key)!,
      date,
      checkIn: iso(date, checkIn),
      checkOut: iso(date, checkOut),
      type,
      description,
      originTz: r.timezone,
      createdById: userIdByKey.get(r.key)!,
    });
  };

  roster.forEach((r, ei) => {
    days.forEach((date, di) => {
      const mode = (ei * 3 + di) % 10;
      const startH = 8 + (ei % 2); // 08:00 or 09:00
      const startIn = `${pad(startH)}:${ei % 3 === 0 ? "45" : "00"}`;

      if (mode === 0) {
        // full leave day
        add(r, date, "09:00", "17:00", leaveType("FULL", r), "Annual leave");
        return;
      }
      if (mode === 5) {
        // half-day leave: morning off, afternoon worked
        add(r, date, "09:00", "13:00", leaveType("HALF", r), "Half day");
        add(r, date, "13:30", "17:30", "OFFICE", "Afternoon session");
        return;
      }
      if (mode === 7) {
        // short leave (a couple hours) plus office blocks either side
        add(r, date, startIn, "11:30", "OFFICE", "Morning work");
        add(r, date, "11:30", "13:00", leaveType("SHORT", r), "Errand");
        add(r, date, "13:45", "17:30", "OFFICE", "Afternoon work");
        return;
      }

      // regular office/home day + a break
      const remote = mode === 2 || mode === 8;
      const endOut = `${pad(startH + 9)}:30`; // ~9.5h span incl. break
      add(r, date, startIn, endOut, remote ? "HOME" : "OFFICE", remote ? "Remote — feature work" : "On-site");
      add(r, date, "13:00", "13:45", "BREAK", "Lunch");
    });
  });

  // One deliberately invalid record (a 13-hour single block) to exercise the
  // data-quality "invalid" flag in the UI.
  const invalid = roster.find((r) => r.key === "elena")!;
  records.push({
    employeeId: employeeIdByKey.get("elena")!,
    date: "2026-07-15",
    checkIn: iso("2026-07-15", "07:00"),
    checkOut: iso("2026-07-15", "20:30"),
    type: AttendanceType.OFFICE,
    description: "Release crunch",
    originTz: invalid.timezone,
    createdById: userIdByKey.get("elena")!,
  });

  return records;
}

interface CalendarSeed {
  date: string;
  isWorkingDay: boolean;
  expectedMinutes: number | null;
  holidayName: string | null;
}

/** ported from makeCalendar() in the source fixtures. */
function buildCalendar(): CalendarSeed[] {
  const out: CalendarSeed[] = [];
  for (let d = new Date(`${CALENDAR_START}T00:00:00.000Z`); d <= new Date(`${CALENDAR_END}T00:00:00.000Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    const date = d.toISOString().slice(0, 10);
    const dow = d.getUTCDay();
    const weekend = dow === 0 || dow === 6;
    const holiday = date === HOLIDAY_DATE;
    out.push({
      date,
      isWorkingDay: !weekend && !holiday,
      expectedMinutes: weekend || holiday ? null : 480,
      holidayName: holiday ? "Founder's Day" : null,
    });
  }
  return out;
}

export async function seedAttendance(prisma: PrismaClient) {
  const DEMO_PASSWORD = bcrypt.hashSync("attendance123", 10);

  // Roster: Users (identity) → Employee profiles (attendance-specific fields).
  // admin/sam are updated in place (no passwordHash/role touched); the
  // `@attendance.demo` trio are created fresh on first run.
  const employeeIdByKey = new Map<string, string>();
  const userIdByKey = new Map<string, string>();
  for (const r of roster) {
    const user = await prisma.user.upsert({
      where: { email: r.email },
      update: { firstName: r.firstName, lastName: r.lastName },
      create: { email: r.email, passwordHash: DEMO_PASSWORD, firstName: r.firstName, lastName: r.lastName, role: r.role },
    });
    userIdByKey.set(r.key, user.id);

    const employee = await prisma.employee.upsert({
      where: { userId: user.id },
      update: {
        name: `${r.firstName} ${r.lastName}`,
        joinedOn: new Date(r.joinedOn),
        confirmedOn: r.confirmedOn ? new Date(r.confirmedOn) : null,
        committedDailyMinutes: r.committedDailyMinutes,
        timezone: r.timezone,
        active: true,
      },
      create: {
        userId: user.id,
        name: `${r.firstName} ${r.lastName}`,
        joinedOn: new Date(r.joinedOn),
        confirmedOn: r.confirmedOn ? new Date(r.confirmedOn) : null,
        committedDailyMinutes: r.committedDailyMinutes,
        timezone: r.timezone,
        active: true,
      },
    });
    employeeIdByKey.set(r.key, employee.id);
  }

  const employeeIds = [...employeeIdByKey.values()];
  const records = buildRecords(employeeIdByKey, userIdByKey);
  const calendarDays = buildCalendar();

  // Idempotent re-run: drop and regenerate the generated child rows, scoped
  // to this seed's own employees / date range only.
  await prisma.attendanceRecord.deleteMany({ where: { employeeId: { in: employeeIds } } });
  await prisma.attendanceRecord.createMany({
    data: records.map((r) => ({ ...r, date: new Date(r.date), checkIn: new Date(r.checkIn), checkOut: new Date(r.checkOut) })),
  });

  await prisma.calendarDay.deleteMany({
    where: { date: { gte: new Date(CALENDAR_START), lte: new Date(CALENDAR_END) } },
  });
  await prisma.calendarDay.createMany({
    data: calendarDays.map((d) => ({
      date: new Date(d.date),
      isWorkingDay: d.isWorkingDay,
      expectedMinutes: d.expectedMinutes,
      holidayName: d.holidayName,
      updatedById: userIdByKey.get("admin")!,
    })),
  });

  console.log(
    `Seeded attendance: ${roster.length} employees, ${records.length} records, ${calendarDays.length} calendar days`,
  );
}
