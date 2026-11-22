import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

const UNIT_MS: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };

/** Parse a jsonwebtoken-style "\d+[smhd]" duration (e.g. "15m", "7d") to milliseconds. */
export function durationMs(value: string): number {
  const m = /^(\d+)([smhd])$/.exec(value.trim());
  return m ? Number(m[1]) * UNIT_MS[m[2]] : 15 * UNIT_MS.m;
}

export interface SessionUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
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
  constructor(private prisma: PrismaService, private jwt: JwtService, private config: ConfigService) {}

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

  async login(email: string, password: string): Promise<IssuedSession> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !user.isActive || !bcrypt.compareSync(password, user.passwordHash)) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return this.issueSession(user);
  }

  /**
   * Sign a fresh access+refresh pair and persist the refresh token (by jti) for rotation/revocation. Public so a
   * generated app's account flows (a reset link, a two-factor code, an invitation) end in this one way to sign in.
   */
  async issueSession(user: User): Promise<IssuedSession> {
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
