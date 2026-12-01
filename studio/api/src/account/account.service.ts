import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** A person as their account page (and an admin's view of them) shows them. */
export interface AccountProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  avatarUrl: string | null;
  role: string;
  isActive: boolean;
  signIn: Array<'password' | 'google'>;
  createdAt: Date;
  lastLoginAt: Date | null;
  counts: { projects: number; apps: number; sites: number; live: number; archived: number };
  spend: { totalUsd: number; months: Array<{ month: string; usd: number }> };
}

export interface AccountProject {
  slug: string;
  name: string;
  kind: string;
  status: string;
  archived: boolean;
  updatedAt: Date;
  spendUsd: number;
}

const MONTHS = 6;

/** "2026-11" for a date, in UTC. */
const monthOf = (d: Date) => d.toISOString().slice(0, 7);

@Injectable()
export class AccountService {
  constructor(private prisma: PrismaService) {}

  async profile(userId: string): Promise<AccountProfile> {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { accounts: { select: { provider: true } } },
    });
    if (!u) throw new NotFoundException('No such person');

    const projects = await this.prisma.project.findMany({
      where: { ownerId: userId },
      select: { kind: true, status: true, archived: true },
    });
    const total = await this.prisma.usageEntry.aggregate({ where: { project: { ownerId: userId } }, _sum: { costUsd: true } });

    // the last MONTHS months, oldest first, each one present even when nothing was spent
    const start = new Date();
    start.setUTCDate(1);
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCMonth(start.getUTCMonth() - (MONTHS - 1));
    const months = new Map<string, number>();
    for (let i = 0; i < MONTHS; i++) {
      const d = new Date(start);
      d.setUTCMonth(start.getUTCMonth() + i);
      months.set(monthOf(d), 0);
    }
    const recent = await this.prisma.usageEntry.findMany({
      where: { project: { ownerId: userId }, createdAt: { gte: start } },
      select: { costUsd: true, createdAt: true },
    });
    for (const r of recent) {
      const m = monthOf(r.createdAt);
      months.set(m, (months.get(m) ?? 0) + Number(r.costUsd));
    }

    const signIn: AccountProfile['signIn'] = [];
    if (u.passwordHash) signIn.push('password');
    if (u.accounts.some((a) => a.provider === 'google')) signIn.push('google');

    const open = projects.filter((p) => !p.archived);
    return {
      id: u.id,
      email: u.email,
      firstName: u.firstName,
      lastName: u.lastName,
      fullName: `${u.firstName} ${u.lastName}`.trim(),
      avatarUrl: u.avatarUrl,
      role: u.role,
      isActive: u.isActive,
      signIn,
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt,
      counts: {
        projects: open.length,
        apps: open.filter((p) => p.kind === 'APP').length,
        sites: open.filter((p) => p.kind === 'SITE').length,
        live: open.filter((p) => p.status === 'LIVE').length,
        archived: projects.length - open.length,
      },
      spend: {
        totalUsd: Number(total._sum.costUsd ?? 0),
        months: [...months].map(([month, usd]) => ({ month, usd: Math.round(usd * 100) / 100 })),
      },
    };
  }

  /** The person's projects, newest first, with what each has spent. */
  async projects(userId: string): Promise<AccountProject[]> {
    const rows = await this.prisma.project.findMany({
      where: { ownerId: userId },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, slug: true, name: true, kind: true, status: true, archived: true, updatedAt: true },
    });
    const spend = await this.prisma.usageEntry.groupBy({
      by: ['projectId'],
      where: { projectId: { in: rows.map((r) => r.id) } },
      _sum: { costUsd: true },
    });
    const by = new Map(spend.map((s) => [s.projectId, Number(s._sum.costUsd ?? 0)]));
    return rows.map(({ id, ...r }) => ({ ...r, spendUsd: by.get(id) ?? 0 }));
  }

  async rename(userId: string, input: { firstName?: unknown; lastName?: unknown }) {
    const clean = (v: unknown, field: string) => {
      if (typeof v !== 'string') throw new BadRequestException(`${field} must be text`);
      const t = v.trim();
      if (t.length > 100) throw new BadRequestException(`${field} is too long`);
      return t;
    };
    const firstName = clean(input.firstName, 'First name');
    if (!firstName) throw new BadRequestException('First name is required');
    const lastName = input.lastName === undefined ? undefined : clean(input.lastName, 'Last name');
    await this.prisma.user.update({ where: { id: userId }, data: { firstName, ...(lastName !== undefined ? { lastName } : {}) } });
    return this.profile(userId);
  }

  /** Every person with the numbers the admin's Users list shows. */
  async list() {
    const users = await this.prisma.user.findMany({
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        avatarUrl: true,
        role: true,
        isActive: true,
        createdAt: true,
        lastLoginAt: true,
        passwordHash: true,
        accounts: { select: { provider: true } },
        _count: { select: { projects: true } },
      },
    });
    const spend = await this.prisma.usageEntry.findMany({ select: { costUsd: true, project: { select: { ownerId: true } } } });
    const byOwner = new Map<string, number>();
    for (const s of spend) byOwner.set(s.project.ownerId, (byOwner.get(s.project.ownerId) ?? 0) + Number(s.costUsd));
    return users.map(({ passwordHash, accounts, _count, ...u }) => ({
      ...u,
      fullName: `${u.firstName} ${u.lastName}`.trim(),
      signIn: [...(passwordHash ? ['password'] : []), ...(accounts.some((a) => a.provider === 'google') ? ['google'] : [])],
      projects: _count.projects,
      spendUsd: Math.round((byOwner.get(u.id) ?? 0) * 100) / 100,
    }));
  }

  /** An admin suspends or restores a person, or changes their role; never their own. Suspending signs them out everywhere. */
  async updateByAdmin(adminId: string, userId: string, input: { isActive?: unknown; role?: unknown }) {
    if (adminId === userId) throw new BadRequestException('You cannot change your own access');
    const data: { isActive?: boolean; role?: 'ADMIN' | 'USER' } = {};
    if (input.isActive !== undefined) {
      if (typeof input.isActive !== 'boolean') throw new BadRequestException('isActive must be true or false');
      data.isActive = input.isActive;
    }
    if (input.role !== undefined) {
      if (input.role !== 'ADMIN' && input.role !== 'USER') throw new BadRequestException('role must be ADMIN or USER');
      data.role = input.role;
    }
    const exists = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!exists) throw new NotFoundException('No such person');
    await this.prisma.user.update({ where: { id: userId }, data });
    // a suspended person, or one whose role changed, signs in again: their refresh tokens stop working
    if (data.isActive === false || data.role) {
      await this.prisma.refreshToken.updateMany({ where: { userId, revoked: false }, data: { revoked: true } });
    }
    return this.profile(userId);
  }
}
