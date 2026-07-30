import { Module } from '@nestjs/common';
import { EmployeesController } from './employees/employees.controller';
import { EmployeesService } from './employees/employees.service';
import { RecordsController } from './records/records.controller';
import { RecordsService } from './records/records.service';
import { CalendarController } from './calendar/calendar.controller';
import { CalendarService } from './calendar/calendar.service';
import { StatusController } from './status/status.controller';
import { StatusService } from './status/status.service';

/**
 * Attendance Core module — employees roster, attendance records, the
 * working-day calendar, and the computed daily status. PrismaService comes
 * from the global PrismaModule, so no imports are needed here.
 */
@Module({
  controllers: [EmployeesController, RecordsController, CalendarController, StatusController],
  providers: [EmployeesService, RecordsService, CalendarService, StatusService],
})
export class AttendanceModule {}
