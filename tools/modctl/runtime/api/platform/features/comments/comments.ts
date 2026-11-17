/**
 * P6, P8 (`comments` on an entity): a discussion on a record. Whoever may open the record reads its comments; the
 * roles the spec names (default: whoever may open it) write them. Replies one level deep; a comment's author edits it
 * for a while, and removes it (or a manager of the record does, leaving "removed"); a thread can be resolved.
 *
 * @mentions are written `@[Name](user:<id>)` (the composer inserts them): each person named is told, once, if — and
 * only if — they may read the record (KH9). The author of the comment replied to is told too.
 *
 *   GET    /comments/:entity/:recordId          the thread, oldest first, replies under their comment
 *   POST   /comments/:entity/:recordId { body, parentId? }
 *   PATCH  /comments/:id { body }               its author, within the edit window
 *   DELETE /comments/:id                         its author, or a role that may edit the record
 *   POST   /comments/:id/resolve { resolved }    a role that may edit the record, or the author
 *   GET    /comments/:entity/:recordId/people?q= who may be mentioned here (they can read the record)
 */
import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Injectable, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../../../common/decorators/current-user.decorator';
import { PrismaService } from '../../../prisma/prisma.service';
import { LiveBus } from '../../live';
import { AppRegistry } from '../../registry';
import { Runtime } from '../../runtime';
import { ScopeService } from '../../scope';
import { TX_OPTS } from '../../tx';
import type { Actor, EntityMeta } from '../../types';

const MENTION = /@\[([^\]]{1,80})\]\(user:([a-z0-9]{8,40})\)/gi;
const MAX = 5000;
const bad = (message: string) => new BadRequestException({ message, statusCode: 400, errors: [{ path: ['body'], message }] });

/** What `comments` on an entity says, as the generated registry gives it. */
export interface CommentRules {
  /** who may write (default: whoever may open the record) */
  roles?: readonly string[];
  /** how long an author may edit, in ms */
  editMs: number;
}

@Injectable()
export class CommentsService {
  constructor(
    private prisma: PrismaService,
    private registry: AppRegistry,
    private rt: Runtime,
    private scope: ScopeService,
    private live: LiveBus,
  ) {}

  private meta(path: string): EntityMeta & { comments: CommentRules } {
    const meta = [...this.registry.entities.values()].find((m) => m.path === path || m.name === path) as (EntityMeta & { comments?: CommentRules }) | undefined;
    if (!meta?.comments) throw new NotFoundException({ message: 'This has no comments', statusCode: 404 });
    return meta as EntityMeta & { comments: CommentRules };
  }

  /** The record, if this person may open it (404 otherwise: the same answer as a record that isn't there). */
  private async record(meta: EntityMeta, actor: Actor, id: string): Promise<Record<string, unknown>> {
    if (!meta.access.detail.includes(actor.role) || actor.deny?.includes(`${meta.name}:detail`)) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
    const where = await this.scope.where(this.prisma as never, meta, actor);
    const row = await (this.prisma as any)[meta.delegate].findFirst({ where: { AND: [{ id }, where] } });
    if (!row) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
    return row;
  }

  /** Someone as they would read this record: their role there (a workspace's, in a workspace app), or none. */
  private async readerAs(userId: string, meta: EntityMeta, row: Record<string, unknown>): Promise<Actor | null> {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, isActive: true } });
    if (!u?.isActive) return null;
    const ws = (meta.tenant ? row.workspaceId : meta.tenantRoot ? row.id : undefined) as string | undefined;
    if (ws) {
      const m = await (this.prisma as any).appMember?.findUnique({ where: { workspaceId_userId: { workspaceId: ws, userId } } });
      if (!m) return null;
      return { id: userId, role: m.role, ws, globalRole: String(u.role) };
    }
    return { id: userId, role: String(u.role) };
  }

  private async mayRead(userId: string, meta: EntityMeta, row: Record<string, unknown>): Promise<boolean> {
    const as = await this.readerAs(userId, meta, row);
    if (!as || !meta.access.detail.includes(as.role)) return false;
    const where = await this.scope.where(this.prisma as never, meta, as);
    return !!(await (this.prisma as any)[meta.delegate].findFirst({ where: { AND: [{ id: row.id }, where] }, select: { id: true } }));
  }

  private shape(c: any, names: Map<string, string>, actor: Actor, meta: EntityMeta & { comments: CommentRules }) {
    const removed = !!c.deletedAt;
    return {
      id: c.id,
      parentId: c.parentId,
      authorId: c.authorId,
      author: names.get(c.authorId) ?? '',
      body: removed ? '' : c.body,
      removed,
      createdAt: c.createdAt,
      editedAt: c.editedAt,
      resolvedAt: c.resolvedAt,
      mine: c.authorId === actor.id,
      canEdit: !removed && c.authorId === actor.id && Date.now() - new Date(c.createdAt).getTime() < meta.comments.editMs,
    };
  }

  async thread(actor: Actor, path: string, recordId: string) {
    const meta = this.meta(path);
    await this.record(meta, actor, recordId);
    const rows = await this.prisma.appComment.findMany({ where: { entity: meta.name, recordId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 500 });
    const names = await this.names(rows.map((r) => r.authorId));
    const canWrite = (meta.comments.roles ?? meta.access.detail).includes(actor.role);
    const canModerate = meta.access.update.includes(actor.role);
    return { data: rows.map((r) => this.shape(r, names, actor, meta)), canWrite, canModerate };
  }

  private async names(ids: string[]): Promise<Map<string, string>> {
    const users = await this.prisma.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, firstName: true, lastName: true } });
    return new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim()]));
  }

  private clean(body: unknown): string {
    if (typeof body !== 'string' || !body.trim()) throw bad('Write something first');
    if (body.length > MAX) throw bad(`At most ${MAX} characters`);
    // plain text: the page draws it as text (no markup is ever run), mentions as names
    return body.replace(/\r\n/g, '\n').trim();
  }

  async add(actor: Actor, path: string, recordId: string, b: { body?: unknown; parentId?: unknown }) {
    const meta = this.meta(path);
    const row = await this.record(meta, actor, recordId);
    if (!(meta.comments.roles ?? meta.access.detail).includes(actor.role)) throw new ForbiddenException({ message: 'You cannot comment here', statusCode: 403 });
    const body = this.clean(b.body);
    let parent: { id: string; authorId: string } | null = null;
    if (b.parentId) {
      const p = await this.prisma.appComment.findFirst({ where: { id: String(b.parentId), entity: meta.name, recordId } });
      if (!p) throw new BadRequestException({ message: 'No such comment to reply to', statusCode: 400, errors: [{ path: ['parentId'], message: 'No such comment' }] });
      // one level of replies: a reply to a reply joins its thread
      parent = { id: p.parentId ?? p.id, authorId: p.authorId };
    }
    const mentioned = [...new Set([...body.matchAll(MENTION)].map((m) => m[2]))].filter((id) => id !== actor.id);
    const readers: string[] = [];
    for (const id of mentioned.slice(0, 20)) if (await this.mayRead(id, meta, row)) readers.push(id);
    const label = meta.label.map((k) => row[k]).filter((x) => x !== null && x !== undefined && x !== '').join(' · ') || meta.name;
    const me = await this.names([actor.id]);
    const plain = body.replace(MENTION, '@$1');
    const created = await this.prisma.$transaction(async (tx) => {
      const c = await tx.appComment.create({
        data: { entity: meta.name, recordId, workspaceId: (row.workspaceId as string | undefined) ?? null, authorId: actor.id, parentId: parent?.id ?? null, body, mentions: readers },
      });
      if (readers.length) {
        await this.rt.notifications?.send(tx as never, { users: readers }, { title: `${me.get(actor.id)} mentioned you on ${label}`, body: plain.slice(0, 200), entity: meta.name, recordId, kind: 'mentions', actorId: actor.id });
      }
      if (parent && parent.authorId !== actor.id && !readers.includes(parent.authorId) && (await this.mayRead(parent.authorId, meta, row))) {
        await this.rt.notifications?.send(tx as never, { users: [parent.authorId] }, { title: `${me.get(actor.id)} replied on ${label}`, body: plain.slice(0, 200), entity: meta.name, recordId, kind: 'comments', actorId: actor.id });
      }
      return c;
    }, TX_OPTS);
    this.touched(meta, recordId);
    return this.shape(created, me, actor, meta);
  }

  private touched(meta: EntityMeta, recordId: string) {
    // open pages showing this entity read again (the event names the entity, never the record or its words)
    void recordId;
    this.live.touched(meta.name);
  }

  private async own(actor: Actor, id: string) {
    const c = await this.prisma.appComment.findUnique({ where: { id } });
    if (!c || c.deletedAt) throw new NotFoundException({ message: 'No such comment', statusCode: 404 });
    const meta = this.meta(c.entity);
    await this.record(meta, actor, c.recordId);
    return { c, meta };
  }

  async edit(actor: Actor, id: string, b: { body?: unknown }) {
    const { c, meta } = await this.own(actor, id);
    if (c.authorId !== actor.id) throw new ForbiddenException({ message: 'Only its author edits a comment', statusCode: 403 });
    if (Date.now() - c.createdAt.getTime() > meta.comments.editMs) throw new ForbiddenException({ message: 'Too late to edit this comment', statusCode: 403 });
    const body = this.clean(b.body);
    const u = await this.prisma.appComment.update({ where: { id }, data: { body, editedAt: new Date() } });
    this.touched(meta, c.recordId);
    return this.shape(u, await this.names([c.authorId]), actor, meta);
  }

  async remove(actor: Actor, id: string) {
    const { c, meta } = await this.own(actor, id);
    if (c.authorId !== actor.id && !meta.access.update.includes(actor.role)) throw new ForbiddenException({ message: 'You cannot remove this comment', statusCode: 403 });
    await this.prisma.appComment.update({ where: { id }, data: { deletedAt: new Date(), deletedById: actor.id } });
    this.touched(meta, c.recordId);
    return { ok: true };
  }

  async resolve(actor: Actor, id: string, b: { resolved?: unknown }) {
    const { c, meta } = await this.own(actor, id);
    if (c.authorId !== actor.id && !meta.access.update.includes(actor.role)) throw new ForbiddenException({ message: 'You cannot resolve this thread', statusCode: 403 });
    const resolved = b.resolved !== false;
    await this.prisma.appComment.update({ where: { id: c.parentId ?? c.id }, data: resolved ? { resolvedAt: new Date(), resolvedById: actor.id } : { resolvedAt: null, resolvedById: null } });
    this.touched(meta, c.recordId);
    return { ok: true, resolved };
  }

  /** Who may be mentioned on this record: people who can read it (in a workspace app, its members who can). */
  async people(actor: Actor, path: string, recordId: string, q: string) {
    const meta = this.meta(path);
    const row = await this.record(meta, actor, recordId);
    const ws = (meta.tenant ? row.workspaceId : meta.tenantRoot ? row.id : undefined) as string | undefined;
    const text = q.trim();
    const match = text ? { OR: [{ firstName: { startsWith: text } }, { lastName: { startsWith: text } }, { email: { startsWith: text } }] } : {};
    let ids: string[] | undefined;
    if (ws) ids = ((await (this.prisma as any).appMember.findMany({ where: { workspaceId: ws }, select: { userId: true } })) as { userId: string }[]).map((m) => m.userId);
    const users = await this.prisma.user.findMany({ where: { isActive: true, ...(ids ? { id: { in: ids } } : {}), ...match }, select: { id: true, firstName: true, lastName: true }, take: 30, orderBy: { firstName: 'asc' } });
    const out: { id: string; name: string }[] = [];
    for (const u of users) {
      if (u.id === actor.id) continue;
      if (await this.mayRead(u.id, meta, row)) out.push({ id: u.id, name: `${u.firstName} ${u.lastName}`.trim() });
      if (out.length >= 8) break;
    }
    return { data: out };
  }
}

@Controller('comments')
export class CommentsController {
  constructor(private comments: CommentsService) {}

  @Get(':entity/:recordId') thread(@CurrentUser() u: AuthUser, @Param('entity') entity: string, @Param('recordId') recordId: string) {
    return this.comments.thread(u, entity, recordId);
  }
  @Get(':entity/:recordId/people') people(@CurrentUser() u: AuthUser, @Param('entity') entity: string, @Param('recordId') recordId: string, @Query('q') q = '') {
    return this.comments.people(u, entity, recordId, q);
  }
  // before ':entity/:recordId', which would otherwise take "/<id>/resolve" as an entity and a record
  @Post(':id/resolve') resolve(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: any) {
    return this.comments.resolve(u, id, b ?? {});
  }
  @Post(':entity/:recordId') add(@CurrentUser() u: AuthUser, @Param('entity') entity: string, @Param('recordId') recordId: string, @Body() b: any) {
    return this.comments.add(u, entity, recordId, b ?? {});
  }
  @Patch(':id') edit(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: any) {
    return this.comments.edit(u, id, b ?? {});
  }
  @Delete(':id') remove(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.comments.remove(u, id);
  }
}
