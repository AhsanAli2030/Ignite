import { Injectable } from '@nestjs/common';
import { CalendarDay, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { QueryCalendarDto, UpsertCalendarDayDto } from './dto/calendar.dto';

export interface CalendarDayRow {
  date: string;
  isWorkingDay: boolean;
  expectedMinutes: number | null;
  holidayName: string | null;
}

@Injectable()
export class CalendarService {
  constructor(private prisma: PrismaService) {}

  private toRow(day: CalendarDay): CalendarDayRow {
    return {
      date: day.date.toISOString().slice(0, 10),
      isWorkingDay: day.isWorkingDay,
      expectedMinutes: day.expectedMinutes,
      holidayName: day.holidayName,
    };
  }

  async list(query: QueryCalendarDto): Promise<CalendarDayRow[]> {
    const where: Prisma.CalendarDayWhereInput = {};
    if (query.from || query.to) {
      where.date = {
        ...(query.from && { gte: new Date(`${query.from}T00:00:00.000Z`) }),
        ...(query.to && { lte: new Date(`${query.to}T00:00:00.000Z`) }),
      };
    }
    const days = await this.prisma.calendarDay.findMany({ where, orderBy: { date: 'asc' } });
    return days.map((d) => this.toRow(d));
  }

  /** Partial PATCH merged over the existing row (matching RecordsService.update's merge style),
   * then normalized. `!= null` (not `!== undefined`) treats an explicit `null` the same as
   * "not provided" — an explicit `null` would otherwise slip past the DTO's @IsOptional and
   * try to write NULL into a NOT NULL column. `'key' in dto` distinguishes "field omitted"
   * from "field explicitly sent" for holidayName, since an explicit `null` there IS meaningful
   * (it clears a stale holiday). Rules, in order:
   *  1. an explicit dto value wins over the existing row
   *  2. explicitly setting isWorkingDay:true without touching holidayName clears a stale
   *     holiday name (the "un-holiday" case — otherwise the stale name would force it back
   *     to non-working on the next line, silently discarding the caller's true)
   *  3. a non-empty holidayName always forces isWorkingDay:false
   *  4. non-working days carry no expected minutes; working days need them */
  async upsertDay(actorId: string, dto: UpsertCalendarDayDto): Promise<CalendarDayRow> {
    const date = new Date(`${dto.date}T00:00:00.000Z`);
    const existing = await this.prisma.calendarDay.findUnique({ where: { date } });

    let holidayName = 'holidayName' in dto ? (dto.holidayName?.trim() || null) : (existing?.holidayName ?? null);
    let isWorkingDay = dto.isWorkingDay != null ? dto.isWorkingDay : (existing?.isWorkingDay ?? true);
    if (dto.isWorkingDay === true && !('holidayName' in dto)) holidayName = null;
    if (holidayName) isWorkingDay = false;
    const expectedMinutes = !isWorkingDay ? null : (dto.expectedMinutes ?? existing?.expectedMinutes ?? 480);

    const data = { isWorkingDay, expectedMinutes, holidayName, updatedById: actorId };
    const day = await this.prisma.calendarDay.upsert({
      where: { date },
      create: { date, ...data },
      update: data,
    });
    return this.toRow(day);
  }
}
