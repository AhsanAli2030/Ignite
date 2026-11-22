import { BadRequestException, Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../../../common/decorators/current-user.decorator';
import { PrismaService } from '../../../prisma/prisma.service';
import { ChatService } from '../../chat';
import { Clock } from '../../clock';
import { LiveBus } from '../../live';
import { AppRegistry } from '../../registry';
import { Runtime } from '../../runtime';
import { ScopeService } from '../../scope';
import { afterCommit } from '../../tx';
import type { NotificationInput, Notifier, Tx } from '../../types';

export type { NotificationInput } from '../../types';

/**
 * In-app notifications (the notifications feature: an app gets it only when it sends any — a notify step, chat,
 * comments, sharing or a bell on a page). Written INSIDE the caller's transaction, so a rolled-back transition leaves
 * no stray notifications behind. It registers itself with the runtime and with chat, which reach it through them.
 */
@Injectable()
export class NotificationService implements Notifier {
  constructor(
    private clock: Clock,
    private live: LiveBus,
    private scope: ScopeService,
    private registry: AppRegistry,
    rt: Runtime,
    chat: ChatService,
  ) {
    rt.notifications = this;
    chat.notifications = this;
  }

  /** A1: the members holding a workspace role in the record's workspace, when that role may read the record. */
  private async workspaceAudience(tx: Tx, role: string, n: NotificationInput): Promise<string[]> {
    if (!n.entity || !n.recordId) return [];
    const meta = this.registry.entities.get(n.entity);
    if (!meta || !meta.access.detail.includes(role)) return [];
    const row = await (tx as any)[meta.delegate].findUnique({ where: { id: n.recordId } });
    const ws = (meta.tenant ? row?.workspaceId : meta.tenantRoot ? row?.id : undefined) as string | undefined;
    if (!ws) return [];
    const where = await this.scope.where(tx, meta, { id: '__audience__', role, ws });
    if (!(await (tx as any)[meta.delegate].findFirst({ where: { AND: [{ id: n.recordId }, where] }, select: { id: true } }))) return [];
    const members: { userId: string }[] = await (tx as any).appMember.findMany({ where: { workspaceId: ws, role }, select: { userId: true } });
    return members.map((m) => m.userId);
  }

  /** Notify these users and roles' people (S4: only those who may read the record); returns who was told. */
  async send(tx: Tx, to: { users?: (string | null | undefined)[]; roles?: string[] }, n: NotificationInput): Promise<string[]> {
    const ids = new Set<string>();
    for (const u of to.users ?? []) if (u && u !== 'system') ids.add(u);
    for (const role of to.roles ?? []) {
      // A1: a workspace role's people are the members holding it in the record's workspace, if that role may read it
      if (this.registry.tenancy?.roles.includes(role)) {
        for (const id of await this.workspaceAudience(tx, role, n)) ids.add(id);
        continue;
      }
      // S4: about a record, a role's people are told only when they may read it (its owners, inside its row filter)
      const audience = n.entity && n.recordId ? await this.scope.audience(tx, n.entity, n.recordId, role) : 'all';
      if (audience !== 'all' && audience.length === 0) continue;
      const users = await tx.user.findMany({
        where: { role: role as never, isActive: true, ...(audience === 'all' ? {} : { id: { in: audience } }) },
        select: { id: true },
      });
      for (const u of users) ids.add(u.id);
    }
    if (ids.size === 0) return [];
    // P1: email only (`channels: ["email"]`): nobody's bell rings
    if (n.channels && !n.channels.includes('app')) return [...ids];
    const createdAt = this.clock.now();
    await tx.notification.createMany({
      data: [...ids].map((userId) => ({
        userId,
        title: n.title.slice(0, 190),
        body: n.body ?? null,
        link: n.link ?? null,
        entity: n.entity ?? null,
        recordId: n.recordId ?? null,
        kind: n.kind ? n.kind.slice(0, 40) : null,
        actorId: n.actorId && n.actorId !== 'system' ? n.actorId : null,
        createdAt,
      })),
    });
    // the bell and the notification centre hear of it once it has committed
    afterCommit(() => this.live.toUsers(ids, { type: 'notification.new', topic: 'notifications', data: { title: n.title.slice(0, 190), kind: n.kind ?? null } }));
    return [...ids];
  }
}

const CURSOR = /^(\d{4}-\d{2}-\d{2}T[\d:.]+Z)_(.+)$/;

/** The value of `kind` that means "no kind" (a declared kind starts with a letter, so it can't be one). */
export const NO_KIND = '-';

/** A `kind` query (a comma list; `-` is the notifications with no kind) as a Prisma condition. */
function kindWhere(kind: string): Record<string, unknown> {
  const all = kind.split(',').map((k) => k.trim()).filter(Boolean);
  const named = all.filter((k) => k !== NO_KIND);
  if (!all.includes(NO_KIND)) return { kind: { in: named } };
  return named.length ? { OR: [{ kind: { in: named } }, { kind: null }] } : { kind: null };
}

/** The person's own notifications: newest first, by page or by cursor, filtered by read state, kind or record. */
@Controller('notifications')
export class NotificationsController {
  constructor(private prisma: PrismaService, private live: LiveBus) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('unread') unread?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('before') before?: string,
    @Query('kind') kind?: string,
    @Query('entity') entity?: string,
    @Query('recordId') recordId?: string,
  ) {
    const take = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const where: Record<string, unknown> = { userId: user.id };
    if (unread === '1' || unread === 'true') where.readAt = null;
    if (kind) Object.assign(where, kindWhere(kind));
    if (entity) where.entity = entity;
    if (recordId) where.recordId = recordId;
    const total = await this.prisma.notification.count({ where });
    const orderBy = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];
    if (before) {
      // a cursor is the last row's "<createdAt ISO>_<id>": the next page starts strictly after it
      const m = CURSOR.exec(before);
      if (!m) throw new BadRequestException({ message: 'invalid cursor', statusCode: 400 });
      const at = new Date(m[1]);
      const rows = await this.prisma.notification.findMany({
        where: { AND: [where, { OR: [{ createdAt: { lt: at } }, { createdAt: at, id: { lt: m[2] } }] }] },
        orderBy,
        take: take + 1,
      });
      return this.withActors(rows.slice(0, take), total, rows.length > take, take);
    }
    const p = Math.max(Number(page) || 1, 1);
    const rows = await this.prisma.notification.findMany({ where, orderBy, skip: (p - 1) * take, take: take + 1 });
    return { ...(await this.withActors(rows.slice(0, take), total, rows.length > take, take)), page: p };
  }

  /** Each row with who caused it (a name and nothing else), and the cursor for the next page. */
  private async withActors(rows: { id: string; createdAt: Date; actorId: string | null }[], total: number, more: boolean, limit: number) {
    const ids = [...new Set(rows.map((r) => r.actorId).filter((x): x is string => !!x))];
    const people = ids.length ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, firstName: true, lastName: true } }) : [];
    const name = new Map(people.map((u) => [u.id, `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim()]));
    const last = rows[rows.length - 1];
    return {
      data: rows.map((r) => ({ ...r, actorName: r.actorId ? (name.get(r.actorId) ?? null) : null })),
      total,
      limit,
      next: more && last ? `${last.createdAt.toISOString()}_${last.id}` : null,
    };
  }

  @Get('unread-count')
  async unreadCount(@CurrentUser() user: AuthUser) {
    return { count: await this.prisma.notification.count({ where: { userId: user.id, readAt: null } }) };
  }

  /** How many there are of each kind, read and unread: the centre's filter chips. */
  @Get('kinds')
  async kinds(@CurrentUser() user: AuthUser) {
    const rows = await this.prisma.notification.groupBy({ by: ['kind'], where: { userId: user.id }, _count: { _all: true } });
    const unread = await this.prisma.notification.groupBy({ by: ['kind'], where: { userId: user.id, readAt: null }, _count: { _all: true } });
    const u = new Map(unread.map((r) => [r.kind ?? '', r._count._all]));
    return rows.map((r) => ({ kind: r.kind, total: r._count._all, unread: u.get(r.kind ?? '') ?? 0 }));
  }

  @Post('read-all')
  @HttpCode(200)
  async readAll(@CurrentUser() user: AuthUser, @Query('kind') kind?: string) {
    const { count } = await this.prisma.notification.updateMany({ where: { userId: user.id, readAt: null, ...(kind ? kindWhere(kind) : {}) }, data: { readAt: new Date() } });
    this.live.toUsers([user.id], { type: 'notification.read', topic: 'notifications', data: { all: true } });
    return { updated: count };
  }

  @Post(':id/read')
  @HttpCode(200)
  async read(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const { count } = await this.prisma.notification.updateMany({ where: { id, userId: user.id }, data: { readAt: new Date() } });
    if (count === 0) throw new NotFoundException('Notification not found');
    this.live.toUsers([user.id], { type: 'notification.read', topic: 'notifications', data: { id } });
    return { ok: true };
  }

  @Post(':id/unread')
  @HttpCode(200)
  async unreadOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const { count } = await this.prisma.notification.updateMany({ where: { id, userId: user.id }, data: { readAt: null } });
    if (count === 0) throw new NotFoundException('Notification not found');
    this.live.toUsers([user.id], { type: 'notification.read', topic: 'notifications', data: { id } });
    return { ok: true };
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const { count } = await this.prisma.notification.deleteMany({ where: { id, userId: user.id } });
    if (count === 0) throw new NotFoundException('Notification not found');
    this.live.toUsers([user.id], { type: 'notification.read', topic: 'notifications', data: { id } });
  }
}
