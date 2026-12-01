import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AccountService } from '../account/account.service';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';

/** Admin-only: the people who use Studio, their projects and spend, and their access. */
@ApiTags('users')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('users')
export class UsersController {
  constructor(private account: AccountService) {}

  @Get()
  list() {
    return this.account.list();
  }

  @Get(':id')
  async one(@Param('id') id: string) {
    const [profile, projects] = await Promise.all([this.account.profile(id), this.account.projects(id)]);
    return { profile, projects };
  }

  /** Suspend / restore (`isActive`) or change `role`. */
  @Patch(':id')
  update(@CurrentUser() admin: AuthUser, @Param('id') id: string, @Body() body: { isActive?: boolean; role?: 'ADMIN' | 'USER' }) {
    return this.account.updateByAdmin(admin.id, id, body ?? {});
  }
}
