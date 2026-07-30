// Run manually: `bun run apps/api/src/attendance/attendance.status.selfcheck.ts`
// Not a test suite (CLAUDE.md: skip tests) — one runnable check for this
// file's branching logic, per the status spec's D9.
import { computeDailyStatus, DailyStatusInput } from './attendance.status';

const DAY = new Date('2026-07-20T00:00:00.000Z'); // a Monday
const NOW_LATE = new Date('2026-07-20T23:00:00.000Z'); // well past any shift's cutoff that day
const SHIFT = {
  startTime: new Date('1970-01-01T09:00:00.000Z'),
  endTime: new Date('1970-01-01T17:30:00.000Z'),
  graceMinutes: 10,
  halfDayThresholdMinutes: 240,
  minimumMinutes: 480,
};

function seg(checkIn: string, checkOut: string, type: string) {
  return {
    checkIn: new Date(`2026-07-20T${checkIn}:00.000Z`),
    checkOut: new Date(`2026-07-20T${checkOut}:00.000Z`),
    type: type as never,
  };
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
  { name: 'Arrival inside grace is not late', input: base({ records: [seg('09:09', '17:30', 'OFFICE')] }), expectStatus: 'PRESENT' },
  { name: 'On time, short day → Half-Day', input: base({ records: [seg('09:00', '12:00', 'OFFICE')] }), expectStatus: 'HALF_DAY' },
  // Boundary rule is strict `<`: exactly-at-threshold (240 worked @ 240) is
  // NOT Half-Day. Semantically right for this shape too — half leave + half
  // work is a complete day.
  { name: 'Half-leave + office at exactly the threshold → Present', input: base({ records: [seg('09:00', '13:00', 'LEAVE_HALF'), seg('13:30', '17:30', 'OFFICE')] }), expectStatus: 'PRESENT' },
  { name: 'Half-leave + office below the threshold → Half-Day', input: base({ records: [seg('09:00', '13:00', 'LEAVE_HALF'), seg('13:30', '17:00', 'OFFICE')] }), expectStatus: 'HALF_DAY' },
  { name: 'No shift configured, meets committedDailyMinutes → Present, flagged', input: base({ shift: undefined, records: [seg('09:00', '17:30', 'OFFICE')] }), expectStatus: 'PRESENT' },
];

let failures = 0;
for (const c of cases) {
  const result = computeDailyStatus(c.input);
  const ok = result.status === c.expectStatus && (c.expectPending ?? false) === result.pending;
  console.log(`${ok ? 'PASS' : 'FAIL'} — ${c.name} (got status=${result.status}, pending=${result.pending}, worked=${result.workedMinutes})`);
  if (!ok) failures += 1;
}

const flagged = computeDailyStatus(base({ shift: undefined, records: [seg('09:00', '17:30', 'OFFICE')] }));
if (flagged.dataQuality !== 'no-shift-configured') {
  console.log(`FAIL — no-shift result must carry dataQuality flag (got ${flagged.dataQuality})`);
  failures += 1;
} else {
  console.log('PASS — no-shift result carries dataQuality flag');
}

if (failures > 0) throw new Error(`${failures} scenario(s) failed`);
console.log(`\nAll ${cases.length + 1} scenarios passed.`);
