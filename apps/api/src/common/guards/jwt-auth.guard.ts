import { ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

/**
 * Global auth guard (secure-by-default): every route requires a valid access
 * token unless explicitly marked @Public().
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private reflector: Reflector) {
    super();
  }

  canActivate(ctx: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) {
      // A public route still ATTACHES a session when one is present, it just
      // never demands one. Without this @CurrentUser() is always undefined on
      // a public handler, so a storefront checkout could not tell a signed-in
      // shopper from a guest — and would take the buyer's identity from the
      // request body, which is precisely what it must not do.
      //
      // Failure is swallowed: a missing or expired token on a public route is
      // the normal case, not an error.
      return Promise.resolve(super.canActivate(ctx))
        .catch(() => true)
        .then(() => true);
    }
    return super.canActivate(ctx);
  }

  /** Never throw for a public route — see `canActivate`. */
  handleRequest<T>(err: unknown, user: T, info: unknown, ctx: ExecutionContext): T {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return (user ?? undefined) as T;
    return super.handleRequest(err, user, info, ctx) as T;
  }
}
