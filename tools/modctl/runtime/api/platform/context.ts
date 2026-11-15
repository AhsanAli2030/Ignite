import { AsyncLocalStorage } from 'node:async_hooks';
import { CallHandler, ExecutionContext, HttpException, HttpStatus, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { Observable } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';

/** What the platform knows about the request in flight: who asks, and from where (the audit log reads it). */
export interface RequestInfo {
  ip?: string;
  userId?: string;
  role?: string;
}

const store = new AsyncLocalStorage<RequestInfo>();

/** The current request's information, or an empty object outside a request (a timer, a seed). */
export function requestInfo(): RequestInfo {
  return store.getStore() ?? {};
}

/**
 * Every request runs inside its own context (the caller's address and account), so code far from the controller —
 * the write gateway's audit log — can say who did a thing and from where without passing it down by hand.
 */
@Injectable()
export class RequestContextInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (ctx.getType() !== 'http') return next.handle();
    const req = ctx.switchToHttp().getRequest<Request & { user?: { id?: string; role?: string } }>();
    const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim();
    const info: RequestInfo = { ip: (forwarded || req.ip || req.socket?.remoteAddress || '').slice(0, 64) || undefined, userId: req.user?.id, role: req.user?.role };
    return new Observable((sub) => store.run(info, () => next.handle().subscribe(sub)));
  }
}

/**
 * S21: an account change takes effect on the next request, not when the 15-minute access token runs out. A signed-in
 * request is checked against the account as it is now (a short cache keeps it cheap): a deactivated account gets 401,
 * and a changed role gets 401 too, so the web app refreshes its session (the refresh carries the new role) and retries.
 */
@Injectable()
export class SessionCheckInterceptor implements NestInterceptor {
  private cache = new Map<string, { role: string; active: boolean; at: number }>();
  private static TTL_MS = 5_000;

  constructor(private prisma: PrismaService) {}

  /** Forget what is cached for an account (a role change, a deactivation, a sign-out of every device). */
  forget(userId: string): void {
    this.cache.delete(userId);
  }

  async intercept(ctx: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (ctx.getType() !== 'http') return next.handle();
    const req = ctx.switchToHttp().getRequest<Request & { user?: { id?: string; role?: string } }>();
    const id = req.user?.id;
    if (!id || process.env.APP_SESSION_CHECK === 'off') return next.handle();
    const now = Date.now();
    let seen = this.cache.get(id);
    if (!seen || now - seen.at > SessionCheckInterceptor.TTL_MS) {
      const u = await this.prisma.user.findUnique({ where: { id }, select: { role: true, isActive: true } });
      seen = { role: String(u?.role ?? ''), active: !!u?.isActive, at: now };
      this.cache.set(id, seen);
    }
    if (!seen.active) throw new HttpException({ message: 'This account is no longer active', statusCode: 401 }, HttpStatus.UNAUTHORIZED);
    if (seen.role && req.user?.role && seen.role !== req.user.role) {
      throw new HttpException({ message: 'Your access changed — please sign in again', statusCode: 401, code: 'ROLE_CHANGED' }, HttpStatus.UNAUTHORIZED);
    }
    return next.handle();
  }
}
