import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '../auth/auth.cookies';

/**
 * A10: the basic protections every generated API has, with no extra package:
 *
 * - security headers on every answer (no MIME sniffing, no framing by other sites, a strict referrer);
 * - a request budget per address: sign-in and sign-up are tight, writes by visitors moderate, the rest generous
 *   (`APP_RATE=off` turns it off; the test harness does, since a test run signs up many people at once);
 * - a lockout: five wrong passwords for one email lock it for 15 minutes, whoever tries (`APP_LOCKOUT=off`).
 *
 * One process: the counters live in memory, like the live channel's state. 429 answers say when to try again.
 */
const WINDOW_MS = 60_000;
// per address per minute: generous enough for a crawl of every page (each page reads several things at once)
const BUDGET = { auth: 30, visitorWrite: 60, any: 3000 };
const LOCK_AFTER = 5;
const LOCK_MS = 15 * 60_000;

interface Bucket {
  n: number;
  resetAt: number;
}

@Injectable()
export class ProtectMiddleware implements NestMiddleware {
  private buckets = new Map<string, Bucket>();
  private failures = new Map<string, { n: number; lockedUntil: number }>();
  private sweptAt = Date.now();

  private take(key: string, limit: number, now: number): number | null {
    const b = this.buckets.get(key);
    if (!b || b.resetAt <= now) {
      this.buckets.set(key, { n: 1, resetAt: now + WINDOW_MS });
      return null;
    }
    b.n++;
    return b.n > limit ? b.resetAt : null;
  }

  private sweep(now: number): void {
    if (now - this.sweptAt < WINDOW_MS) return;
    this.sweptAt = now;
    for (const [k, b] of this.buckets) if (b.resetAt <= now) this.buckets.delete(k);
    for (const [k, f] of this.failures) if (f.lockedUntil <= now && f.n === 0) this.failures.delete(k);
  }

  private tooMany(res: Response, until: number, message: string): void {
    res.setHeader('Retry-After', String(Math.max(1, Math.ceil((until - Date.now()) / 1000))));
    res.status(429).json({ message, statusCode: 429 });
  }

  use(req: Request, res: Response, next: NextFunction): void {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');

    const now = Date.now();
    this.sweep(now);
    const path = req.originalUrl.split('?')[0];
    const ip = (String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
    // a refresh with no refresh cookie is every signed-out page asking "am I signed in?": it costs nothing and must not
    // spend the sign-in budget, or ~30 signed-out page views from one address (an office, a phone network) lock sign-in
    const cookies = String(req.headers.cookie ?? '');
    const idleRefresh = /\/auth\/refresh$/.test(path) && !cookies.includes(`${REFRESH_COOKIE}=`);
    const isAuth = req.method === 'POST' && !idleRefresh && /\/(auth\/(login|refresh|forgot|reset|magic|two-factor|verify|invites\/accept)|workspaces\/sign-up|account\/(register|password|magic|login)[^/]*)(\/|$)/.test(path);
    const signedIn = !!(req.headers.cookie && String(req.headers.cookie).includes(`${ACCESS_COOKIE}=`)) || /^Bearer /i.test(String(req.headers.authorization ?? ''));

    if (process.env.APP_RATE !== 'off') {
      const bucket = isAuth ? 'auth' : req.method !== 'GET' && !signedIn ? 'visitorWrite' : 'any';
      const until = this.take(`${bucket}:${ip}`, BUDGET[bucket], now);
      if (until) return this.tooMany(res, until, 'Too many requests — please wait a moment and try again');
    }

    // a lockout per email on sign-in: five wrong passwords, then 15 minutes, whoever tries
    if (process.env.APP_LOCKOUT !== 'off' && req.method === 'POST' && /\/auth\/login$/.test(path)) {
      const email = String((req.body as { email?: unknown })?.email ?? '').trim().toLowerCase();
      if (email) {
        const f = this.failures.get(email);
        if (f && f.lockedUntil > now) return this.tooMany(res, f.lockedUntil, 'Too many wrong passwords for this account — try again in a few minutes');
        res.on('finish', () => {
          const g = this.failures.get(email) ?? { n: 0, lockedUntil: 0 };
          if (res.statusCode === 401) {
            g.n++;
            if (g.n >= LOCK_AFTER) {
              g.lockedUntil = Date.now() + LOCK_MS;
              g.n = 0;
            }
            this.failures.set(email, g);
          } else if (res.statusCode < 300) this.failures.delete(email);
        });
      }
    }
    next();
  }
}
