import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private prisma: PrismaService) {}

  /** Admin-only: full user list (backs the /template/admin/users page). */
  @Roles('ADMIN')
  @Get()
  list() {
    return this.prisma.user.findMany({
      select: { id: true, email: true, firstName: true, lastName: true, role: true, isActive: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** Any authenticated user (no @Roles) — demonstrates the auth-only default. */
  @Get('me/summary')
  summary(@CurrentUser() user: AuthUser) {
    return { id: user.id, role: user.role };
  }
}
