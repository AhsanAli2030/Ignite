import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { filterScope } from '../attendance.scope';
import { computeDailyStatus, DailyStatusResult, ShiftPolicy } from '../attendance.status';
import { Segment } from '../attendance.compute';
import { QueryStatusDto } from './dto/status.dto';

export interface DailyStatusRow extends DailyStatusResult {
  employeeId: string;
  employeeName: string;
  date: string;
}

/** Hard cap on the computed grid (employees × days) for one request — the
 *  spec accepts on-demand compute at this data size, but an unbounded
 *  org-wide × multi-year query shouldn't be constructible by accident. */
const MAX_CELLS = 20_000;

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
    });
    const employeeIds = employees.map((e) => e.id);

    const dayCount = Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1;
    if (employees.length * dayCount > MAX_CELLS) {
      throw new BadRequestException(`Range too large (${employees.length} employees × ${dayCount} days) — narrow the query.`);
    }

    // Employee.shiftId is a relation-less scalar (see the schema note) — the
    // Shift join is manual, same pattern as records.service.ts's namesFor().
    const shiftIds = [...new Set(employees.map((e) => e.shiftId).filter((id): id is string => id !== null))];
    const [shifts, calendarDays, records, leaves] = await Promise.all([
      shiftIds.length ? this.prisma.shift.findMany({ where: { id: { in: shiftIds } } }) : Promise.resolve([]),
      this.prisma.calendarDay.findMany({ where: { date: { gte: from, lte: to } } }),
      this.prisma.attendanceRecord.findMany({ where: { employeeId: { in: employeeIds }, date: { gte: from, lte: to } } }),
      this.prisma.leaveRequest.findMany({
        where: { employeeId: { in: employeeIds }, startDate: { lte: to }, endDate: { gte: from } },
      }),
    ]);

    const shiftById = new Map(shifts.map((s) => [s.id, s]));
    const calendarByDate = new Map(calendarDays.map((c) => [c.date.toISOString().slice(0, 10), c]));

    // Bucket records per employee-day once — avoids a full scan per cell.
    const recordsByCell = new Map<string, Segment[]>();
    for (const r of records) {
      const key = `${r.employeeId}:${r.date.toISOString().slice(0, 10)}`;
      const list = recordsByCell.get(key);
      const seg: Segment = { checkIn: r.checkIn, checkOut: r.checkOut, type: r.type };
      if (list) list.push(seg);
      else recordsByCell.set(key, [seg]);
    }

    const now = new Date();
    const rows: DailyStatusRow[] = [];

    for (const employee of employees) {
      const shiftRow = employee.shiftId ? shiftById.get(employee.shiftId) : undefined;
      const shift: ShiftPolicy | undefined = shiftRow
        ? {
            startTime: shiftRow.startTime,
            endTime: shiftRow.endTime,
            graceMinutes: shiftRow.graceMinutes,
            halfDayThresholdMinutes: shiftRow.halfDayThresholdMinutes,
            minimumMinutes: shiftRow.minimumMinutes,
          }
        : undefined;

      for (let d = new Date(from); d.getTime() <= to.getTime(); d.setUTCDate(d.getUTCDate() + 1)) {
        const dateKey = d.toISOString().slice(0, 10);
        const queryDate = new Date(d);
        const calendarDay = calendarByDate.get(dateKey);
        const onApprovedLeave = leaves.some(
          (l) =>
            l.employeeId === employee.id &&
            l.startDate.getTime() <= queryDate.getTime() &&
            l.endDate.getTime() >= queryDate.getTime(),
        );

        const result = computeDailyStatus({
          queryDate,
          calendarDay: calendarDay
            ? { isWorkingDay: calendarDay.isWorkingDay, holidayName: calendarDay.holidayName }
            : undefined,
          shift,
          committedDailyMinutes: employee.committedDailyMinutes,
          records: recordsByCell.get(`${employee.id}:${dateKey}`) ?? [],
          onApprovedLeave,
          now,
        });

        rows.push({ ...result, employeeId: employee.id, employeeName: employee.name, date: dateKey });
      }
    }

    return rows;
  }
}
