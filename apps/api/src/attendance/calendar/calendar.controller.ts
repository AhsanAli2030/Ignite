import { Body, Controller, Get, Patch, Query } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { CalendarService } from './calendar.service';
import { QueryCalendarDto, UpsertCalendarDayDto } from './dto/calendar.dto';

@Controller('attendance/calendar')
export class CalendarController {
  constructor(private calendar: CalendarService) {}

  // Authed-by-default (global JwtAuthGuard); any signed-in user may read the calendar.
  @Get() list(@Query() query: QueryCalendarDto) { return this.calendar.list(query); }

  @Roles('ADMIN')
  @Patch() upsert(@CurrentUser() user: AuthUser, @Body() dto: UpsertCalendarDayDto) {
    return this.calendar.upsertDay(user.id, dto);
  }
}
