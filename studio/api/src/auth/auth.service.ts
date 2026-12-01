import { HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { User } from '../prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import type { GoogleProfile } from './google.service';

const UNIT_MS: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };

/** Parse a jsonwebtoken-style "\d+[smhd]" duration (e.g. "15m", "7d") to milliseconds. */
export function durationMs(value: string): number {
  const m = /^(\d+)([smhd])$/.exec(value.trim());
  return m ? Number(m[1]) * UNIT_MS[m[2]] : 15 * UNIT_MS.m;
}

/** Sign-in attempts one address may make for one email before sign-in stops answering, and how long the count (and then the wait) lasts. */
export const LOGIN_MAX_FAILS = 10;
export const LOGIN_WINDOW_MS = 60_000;

/** 429, in the words Studio's sign-in screen has a sentence for ("Too many tries, so try again in a minute"); `Retry-After` is set by the controller. */
export class TooManySignIns extends HttpException {
  constructor(readonly retryAfterSeconds: number) {
    super({ statusCode: 429, message: 'Too many tries', error: 'Too Many Requests' }, HttpStatus.TOO_MANY_REQUESTS);
  }
}

export interface SessionUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  avatarUrl: string | null;
  roles: string[];
}

export interface IssuedSession {
  user: SessionUser;
  accessToken: string;
  refreshToken: string;
  accessMaxAge: number;
  refreshMaxAge: number;
  accessExpiresAt: number;
}

/** Refresh tokens are high-entropy — a fast hash (not bcrypt) is the right store, and avoids bcrypt's 72-byte truncation. */
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

@Injectable()
export class AuthService {
  /** Attempts in the current window, by `address|email`: each is counted the moment it is made (see `login`). ponytail: in memory, so one API process and an empty start after a restart; keep it in the database (or Redis) if the API ever runs as several processes. */
  private attempts = new Map<string, { fails: number; until: number }>();

  constructor(private prisma: PrismaService, private jwt: JwtService, private config: ConfigService) {}

  /**
   * Seconds left of the wait when `key` has used its attempts, else 0. Ended windows are dropped from the front of the map: it is in the order
   * the windows end (a window is LOGIN_WINDOW_MS from its first attempt, it is never extended, and `count` appends a window that starts again), so the
   * first live one ends the scan and the map never holds more than a minute of attempts. A clock stepped back would leave an ended one behind
   * a live one a little longer, so the key's own window is checked here, not trusted to the scan.
   */
  private wait(key: string, now: number): number {
    for (const [k, a] of this.attempts) {
      if (a.until > now) break;
      this.attempts.delete(k);
    }
    const a = this.attempts.get(key);
    return a && a.until > now && a.fails >= LOGIN_MAX_FAILS ? Math.ceil((a.until - now) / 1000) : 0;
  }

  /** Counts an attempt in `key`'s window, opening a new one (at the end of the map) when it has none or its last has ended; returns the window it counted in. */
  private count(key: string, now: number) {
    const a = this.attempts.get(key);
    if (a && a.until > now) {
      a.fails++;
      return a;
    }
    const opened = { fails: 1, until: now + LOGIN_WINDOW_MS };
    this.attempts.delete(key);
    this.attempts.set(key, opened);
    return opened;
  }

  /** Gives an attempt back: only to the window it was counted in (one that ended and started again during the wait is not touched), and never below 0. */
  private release(key: string, slot: { fails: number }) {
    if (this.attempts.get(key) !== slot || slot.fails < 1) return;
    if (--slot.fails === 0) this.attempts.delete(key);
  }

  private accessSecret() {
    return this.config.get<string>('JWT_ACCESS_SECRET')!;
  }
  private refreshSecret() {
    return this.config.get<string>('JWT_REFRESH_SECRET')!;
  }
  private accessTtl() {
    return this.config.get<string>('JWT_ACCESS_TTL') ?? '15m';
  }
  private refreshTtl() {
    return this.config.get<string>('JWT_REFRESH_TTL') ?? '7d';
  }

  private toSessionUser(u: User): SessionUser {
    return {
      id: u.id,
      email: u.email,
      firstName: u.firstName,
      lastName: u.lastName,
      fullName: `${u.firstName} ${u.lastName}`.trim(),
      avatarUrl: u.avatarUrl,
      roles: [u.role], // one-element array — the frontend consumes User.roles: string[]
    };
  }

  /**
   * Create an account. The ONLY place outside the seed that hashes a password
   * — a generated storefront's registration calls this rather than reaching
   * for bcrypt, because two hashing paths is how one of them ends up wrong
   * (a different cost factor, a missed normalisation, a truncation).
   *
   * Runs inside the caller's transaction when one is given, so a registration
   * that later fails cannot leave an orphaned account behind.
   */
  async createUser(
    input: { email: string; password: string; firstName: string; lastName: string; role: string },
    tx?: { user: { create: (args: unknown) => Promise<{ id: string }> } },
  ): Promise<{ id: string }> {
    const client = tx ?? this.prisma;
    return (client as typeof this.prisma).user.create({
      data: {
        email: input.email.trim().toLowerCase(),
        passwordHash: bcrypt.hashSync(input.password, 10),
        firstName: input.firstName,
        lastName: input.lastName,
        role: input.role as never,
      },
      select: { id: true },
    });
  }

  /**
   * Signs in. After LOGIN_MAX_FAILS attempts inside LOGIN_WINDOW_MS from one address for one email it answers 429 until the window ends, whatever
   * password comes (so a guess cannot tell it was right); a success clears the count. An attempt is counted before anything is awaited, so a burst
   * of parallel guesses is counted as they arrive, not after the first has been checked: exactly LOGIN_MAX_FAILS of them get an answer. The password is
   * checked without blocking the loop that serves builds. An attempt that fails for another reason (the database is down) is not a wrong password and is not counted.
   */
  async login(email: string, password: string, from = ''): Promise<IssuedSession> {
    const key = `${from}|${email.trim().toLowerCase()}`;
    const now = Date.now();
    const wait = this.wait(key, now);
    if (wait) throw new TooManySignIns(wait);
    const slot = this.count(key, now);
    let user: User | null;
    let right = false;
    try {
      user = await this.prisma.user.findUnique({ where: { email } });
      // an account made by Google sign-in has no password: no password signs in to it
      right = !!user && user.isActive && !!user.passwordHash && (await bcrypt.compare(password, user.passwordHash));
    } catch (e) {
      // the database (or the check) failed, which says nothing about the password: the attempt is given back, so an outage cannot lock a person out
      this.release(key, slot);
      throw e;
    }
    if (!user || !right) throw new UnauthorizedException('Invalid email or password');
    this.attempts.delete(key);
    user = await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    return this.issueSession(user);
  }

  /** Emails in STUDIO_ADMIN_EMAILS (comma-separated) become ADMIN when their account is first made by Google sign-in. */
  private adminEmails(): Set<string> {
    return new Set(
      (this.config.get<string>('STUDIO_ADMIN_EMAILS') ?? '')
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    );
  }

  /**
   * Signs in with a verified Google identity, making the account on the first visit. The identity is found by
   * Google's `sub`; else an account with the same (verified) email gets it linked, so a person who had a password
   * keeps one account with two ways in; else a new account is made.
   */
  async signInWithGoogle(g: GoogleProfile): Promise<IssuedSession> {
    const linked = await this.prisma.account.findUnique({
      where: { provider_providerAccountId: { provider: 'google', providerAccountId: g.sub } },
      include: { user: true },
    });
    let user: User;
    if (linked) {
      user = linked.user;
    } else {
      const byEmail = await this.prisma.user.findUnique({ where: { email: g.email } });
      if (byEmail) {
        await this.prisma.account.create({ data: { userId: byEmail.id, provider: 'google', providerAccountId: g.sub } });
        user = byEmail;
      } else {
        user = await this.prisma.user.create({
          data: {
            email: g.email,
            passwordHash: null,
            firstName: g.firstName.slice(0, 100),
            lastName: g.lastName.slice(0, 100),
            avatarUrl: g.picture,
            role: this.adminEmails().has(g.email) ? 'ADMIN' : 'USER',
            accounts: { create: { provider: 'google', providerAccountId: g.sub } },
          },
        });
      }
    }
    if (!user.isActive) throw new UnauthorizedException('This account is suspended');
    // an email in STUDIO_ADMIN_EMAILS is an admin at every sign-in, however its account was made
    const promote = user.role !== 'ADMIN' && this.adminEmails().has(user.email.toLowerCase());
    user = await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date(), ...(g.picture ? { avatarUrl: g.picture } : {}), ...(promote ? { role: 'ADMIN' as const } : {}) },
    });
    return this.issueSession(user);
  }

  /** Sign a fresh access+refresh pair and persist the refresh token (by jti) for rotation/revocation. */
  private async issueSession(user: User): Promise<IssuedSession> {
    const accessTtl = this.accessTtl();
    const refreshTtl = this.refreshTtl();
    const accessMaxAge = durationMs(accessTtl);
    const refreshMaxAge = durationMs(refreshTtl);

    // `expiresIn as any`: @types/jsonwebtoken types this as a `StringValue` template
    // literal; our TTL comes from config as a plain string, which is valid at runtime.
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, role: user.role },
      { secret: this.accessSecret(), expiresIn: accessTtl as unknown as number },
    );

    const jti = randomUUID();
    const refreshToken = await this.jwt.signAsync(
      { sub: user.id, jti },
      { secret: this.refreshSecret(), expiresIn: refreshTtl as unknown as number },
    );
    await this.prisma.refreshToken.create({
      data: { id: jti, userId: user.id, tokenHash: sha256(refreshToken), expiresAt: new Date(Date.now() + refreshMaxAge) },
    });

    return {
      user: this.toSessionUser(user),
      accessToken,
      refreshToken,
      accessMaxAge,
      refreshMaxAge,
      accessExpiresAt: Date.now() + accessMaxAge,
    };
  }

  /** Verify + rotate a refresh token: revoke the presented jti, issue a new pair. */
  async rotate(rawRefreshToken?: string): Promise<IssuedSession> {
    if (!rawRefreshToken) throw new UnauthorizedException('Missing refresh token');

    let payload: { sub: string; jti: string };
    try {
      payload = await this.jwt.verifyAsync(rawRefreshToken, { secret: this.refreshSecret() });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const row = await this.prisma.refreshToken.findUnique({ where: { id: payload.jti } });
    if (!row || row.revoked || row.userId !== payload.sub || row.expiresAt < new Date() || row.tokenHash !== sha256(rawRefreshToken)) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    await this.prisma.refreshToken.update({ where: { id: row.id }, data: { revoked: true } });

    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || !user.isActive) throw new UnauthorizedException();
    return this.issueSession(user);
  }

  /** Best-effort revoke on logout; never throws (an already-invalid token has nothing to revoke). */
  async logout(rawRefreshToken?: string): Promise<void> {
    if (!rawRefreshToken) return;
    try {
      const payload = await this.jwt.verifyAsync<{ jti: string }>(rawRefreshToken, { secret: this.refreshSecret() });
      await this.prisma.refreshToken.updateMany({ where: { id: payload.jti }, data: { revoked: true } });
    } catch {
      /* invalid/expired — nothing to revoke */
    }
  }

  async session(userId: string): Promise<{ user: SessionUser }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    return { user: this.toSessionUser(user) };
  }
}
