import { Controller, Get, HttpCode, Injectable, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { Clock } from './clock';
import type { Tx } from './types';

export interface NotificationInput {
  title: string;
  body?: string | null;
  link?: string | null;
  entity?: string | null;
  recordId?: string | null;
}

/**
 * In-app notifications. Written INSIDE the caller's transaction, so a
 * rolled-back transition leaves no stray notifications behind.
 */
@Injectable()
export class NotificationService {
  constructor(private clock: Clock) {}

  async send(tx: Tx, to: { users?: (string | null | undefined)[]; roles?: string[] }, n: NotificationInput): Promise<void> {
    const ids = new Set<string>();
    for (const u of to.users ?? []) if (u && u !== 'system') ids.add(u);
    if (to.roles?.length) {
      const users = await tx.user.findMany({ where: { role: { in: to.roles as never }, isActive: true }, select: { id: true } });
      for (const u of users) ids.add(u.id);
    }
    if (ids.size === 0) return;
    const createdAt = this.clock.now();
    await tx.notification.createMany({
      data: [...ids].map((userId) => ({
        userId,
        title: n.title.slice(0, 190),
        body: n.body ?? null,
        link: n.link ?? null,
        entity: n.entity ?? null,
        recordId: n.recordId ?? null,
        createdAt,
      })),
    });
  }
}

@Controller('notifications')
export class NotificationsController {
  constructor(private prisma: PrismaService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query('unread') unread?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    const take = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const skip = (Math.max(Number(page) || 1, 1) - 1) * take;
    const where = { userId: user.id, ...(unread === '1' || unread === 'true' ? { readAt: null } : {}) };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip, take }),
      this.prisma.notification.count({ where }),
    ]);
    return { data, total, page: Math.max(Number(page) || 1, 1), limit: take };
  }

  @Get('unread-count')
  async unreadCount(@CurrentUser() user: AuthUser) {
    return { count: await this.prisma.notification.count({ where: { userId: user.id, readAt: null } }) };
  }

  @Post('read-all')
  @HttpCode(200)
  async readAll(@CurrentUser() user: AuthUser) {
    const { count } = await this.prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
    return { updated: count };
  }

  @Post(':id/read')
  @HttpCode(200)
  async read(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const { count } = await this.prisma.notification.updateMany({ where: { id, userId: user.id }, data: { readAt: new Date() } });
    if (count === 0) throw new NotFoundException('Notification not found');
    return { ok: true };
  }
}
