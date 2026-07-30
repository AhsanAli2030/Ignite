import { Controller, Get, Query } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { StatusService } from './status.service';
import { QueryStatusDto } from './dto/status.dto';

// Authed-by-default via the global JwtAuthGuard. Per-user scoping lives in
// StatusService via filterScope: non-admins are forced to their own employee.
@Controller('attendance/status')
export class StatusController {
  constructor(private status: StatusService) {}

  @Get() list(@CurrentUser() user: AuthUser, @Query() query: QueryStatusDto) {
    return this.status.list(user, query);
  }
}
