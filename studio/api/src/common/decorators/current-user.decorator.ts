import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Role } from '../../prisma/client';

/** The authenticated principal attached to the request by JwtStrategy.validate(). */
export interface AuthUser {
  id: string;
  role: Role;
}

export const CurrentUser = createParamDecorator(
  (_data, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user,
);
