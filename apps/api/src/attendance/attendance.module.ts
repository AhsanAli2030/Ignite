import { Module } from '@nestjs/common';
import { EmployeesController } from './employees/employees.controller';
import { EmployeesService } from './employees/employees.service';
import { RecordsController } from './records/records.controller';
import { RecordsService } from './records/records.service';
import { CalendarController } from './calendar/calendar.controller';
import { CalendarService } from './calendar/calendar.service';

/**
 * Attendance Core module — employees roster, attendance records, and the
 * working-day calendar. PrismaService comes from the global PrismaModule, so
 * no imports are needed here.
 */
@Module({
  controllers: [EmployeesController, RecordsController, CalendarController],
  providers: [EmployeesService, RecordsService, CalendarService],
})
export class AttendanceModule {}
