import type { PrismaClient } from '@prisma/client';

/**
 * [owned] Seed fixtures for the "workforce" module. Scaffolded once by
 * `module:gen`; never regenerated or overwritten.
 *
 * Runs AFTER seedAttendance in seed.ts main() (pin order), so the roster
 * employees exist. Idempotent: the shift upserts by fixed id; leave rows are
 * delete-and-recreated; shift assignment re-applies on every run (the
 * attendance seed's employee upsert never touches shiftId, so it survives).
 *
 * Data intent (status-engine verification):
 *  - priya + marcus on the Day Shift → Late/Half-Day/Present all reachable.
 *  - admin/sam/elena deliberately shift-less → exercises the
 *    `no-shift-configured` fallback (an acknowledged spec risk, surfaced not
 *    hidden).
 *  - elena's LeaveRequest sits AFTER the attendance record window
 *    (records end 2026-07-21) → exercises On-Leave-via-table distinctly from
 *    the LEAVE_FULL-typed records already in seed-attendance.
 */
export async function seedWorkforce(prisma: PrismaClient) {
  const day = {
    name: 'Day Shift',
    startTime: new Date('1970-01-01T09:00:00.000Z'),
    endTime: new Date('1970-01-01T17:30:00.000Z'),
    graceMinutes: 10,
    halfDayThresholdMinutes: 240,
    minimumMinutes: 480,
    isOvernight: false,
    active: true,
  };
  const dayShift = await prisma.shift.upsert({
    where: { id: 'seed-day-shift' },
    update: day,
    create: { id: 'seed-day-shift', ...day },
  });

  const byEmail = async (email: string) => {
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!user) return null;
    return prisma.employee.findUnique({ where: { userId: user.id }, select: { id: true } });
  };

  let assigned = 0;
  for (const email of ['priya.sharma@attendance.demo', 'marcus.chen@attendance.demo']) {
    const emp = await byEmail(email);
    if (!emp) continue; // roster seed not run — skip quietly, this seed is additive
    await prisma.employee.update({ where: { id: emp.id }, data: { shiftId: dayShift.id } });
    assigned += 1;
  }

  let leaveRows = 0;
  const elena = await byEmail('elena.popescu@attendance.demo');
  const admin = await byEmail('admin@codecraft.dev');
  if (elena) {
    await prisma.leaveRequest.deleteMany({ where: { employeeId: elena.id } });
    await prisma.leaveRequest.create({
      data: {
        employeeId: elena.id,
        startDate: new Date('2026-07-22'),
        endDate: new Date('2026-07-23'),
        reason: 'Personal time',
        createdById: admin ? admin.id : null,
      },
    });
    leaveRows = 1;
  }

  console.log(`Seeded workforce: 1 shift, ${assigned} assignments, ${leaveRows} leave request(s)`);
}
