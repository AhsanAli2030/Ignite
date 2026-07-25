import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { RecordsService } from './records.service';
import { BulkDto, CreateRecordDto, QueryRecordDto, UpdateRecordDto } from './dto/record.dto';

// Authed-by-default via the global JwtAuthGuard. Per-user scoping (D3) lives in RecordsService:
// non-admins are resolved to their own employee in-module; admins are org-wide.
@Controller('attendance/records')
export class RecordsController {
  constructor(private records: RecordsService) {}

  @Get() list(@CurrentUser() user: AuthUser, @Query() query: QueryRecordDto) {
    return this.records.list(user, query);
  }

  @Post() create(@CurrentUser() user: AuthUser, @Body() dto: CreateRecordDto) {
    return this.records.create(user, dto);
  }

  @Roles('ADMIN')
  @Post('bulk')
  bulk(@CurrentUser() user: AuthUser, @Body() dto: BulkDto) {
    return this.records.bulkCreate(user.id, dto);
  }

  @Patch(':id') update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateRecordDto) {
    return this.records.update(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.records.remove(user, id);
  }
}
