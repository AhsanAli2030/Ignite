import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { AccountService } from './account.service';

/** The signed-in person's own account: who they are, their projects, what they have spent. */
@ApiTags('account')
@ApiBearerAuth()
@Controller('account')
export class AccountController {
  constructor(private account: AccountService) {}

  @Get()
  me(@CurrentUser() user: AuthUser) {
    return this.account.profile(user.id);
  }

  @Get('projects')
  projects(@CurrentUser() user: AuthUser) {
    return this.account.projects(user.id);
  }

  /** Only the name can be changed here; the email belongs to the sign-in. */
  @Patch()
  rename(@CurrentUser() user: AuthUser, @Body() body: { firstName?: string; lastName?: string }) {
    return this.account.rename(user.id, body ?? {});
  }
}
