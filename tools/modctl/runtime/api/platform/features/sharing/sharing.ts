/**
 * A5 (`share` on an entity): a record shared beyond who its rules let see it — with a person (to read it, or edit it),
 * or by a link (read only, expiring). Whoever may edit the record shares it and takes shares back. A person's share
 * counts in every read of that record (lists, the record, its thread) inside their workspace; a link opens a read-only
 * copy of the record (the fields any role may see) with no sign-in, until it runs out or is revoked.
 *
 *   GET    /shares/:entity/:recordId                  the record's shares
 *   POST   /shares/:entity/:recordId { userId, access }   share with a person (a member of the workspace)
 *   POST   /shares/:entity/:recordId/link { days? }   a link (its address is in the answer, once)
 *   DELETE /shares/:id                                take one back
 *   GET    /shared/:token                             the record through a link (public)
 */
import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Injectable, NotFoundException, Param, Post } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { AuthUser, CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { PrismaService } from '../../../prisma/prisma.service';
import { AppRegistry } from '../../registry';
import { Runtime } from '../../runtime';
import { ScopeService } from '../../scope';
import type { Actor, EntityMeta, Tx } from '../../types';

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
const webUrl = () => (process.env.APP_WEB_URL ?? `http://localhost:${Number(process.env.PORT ?? 3001) - 1}`).replace(/\/$/, '');

/** What `share` on an entity says (from the generated registry). */
export interface ShareRules {
  people: boolean;
  /** how long a link lasts at most, in ms; null: links are off */
  linkMs: number | null;
}

@Injectable()
export class SharingService {
  constructor(
    private prisma: PrismaService,
    private registry: AppRegistry,
    private rt: Runtime,
    private scope: ScopeService,
  ) {
    registry.sharing = { sharedIds: (tx, meta, actor, access) => this.sharedIds(tx, meta, actor, access) };
  }

  /** The records of this entity shared with this person (to read, or with `edit` to change). */
  async sharedIds(tx: Tx, meta: EntityMeta, actor: Actor, access: 'view' | 'edit' = 'view'): Promise<string[]> {
    if (actor.system || !meta.share) return [];
    const now = this.rt.now();
    const rows: { recordId: string }[] = await (tx as any).appShare.findMany({
      where: { entity: meta.name, userId: actor.id, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }], ...(access === 'edit' ? { access: 'edit' } : {}), ...(meta.tenant ? { workspaceId: actor.ws ?? '__none__' } : {}) },
      select: { recordId: true },
      take: 1000,
    });
    return rows.map((r) => r.recordId);
  }

  private meta(path: string): EntityMeta & { share: ShareRules } {
    const meta = [...this.registry.entities.values()].find((m) => m.path === path || m.name === path) as (EntityMeta & { share?: ShareRules }) | undefined;
    if (!meta?.share) throw new NotFoundException({ message: 'This cannot be shared', statusCode: 404 });
    return meta as EntityMeta & { share: ShareRules };
  }

  /** The record, for someone who may share it: they may edit it and read it. */
  private async editable(meta: EntityMeta, actor: Actor, id: string) {
    if (!meta.access.update.includes(actor.role) || actor.deny?.includes(`${meta.name}:update`)) throw new ForbiddenException({ message: 'Only people who may edit it share it', statusCode: 403 });
    const where = await this.scope.where(this.prisma as never, meta, actor);
    const row = await (this.prisma as any)[meta.delegate].findFirst({ where: { AND: [{ id }, where] } });
    if (!row) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
    return row as Record<string, unknown>;
  }

  async list(actor: Actor, path: string, recordId: string) {
    const meta = this.meta(path);
    await this.editable(meta, actor, recordId);
    const rows = await this.prisma.appShare.findMany({ where: { entity: meta.name, recordId, revokedAt: null }, orderBy: { createdAt: 'asc' } });
    const users = await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.userId).filter((x): x is string => !!x) } }, select: { id: true, firstName: true, lastName: true, email: true } });
    const now = this.rt.now();
    return {
      data: rows.map((r) => {
        const u = users.find((x) => x.id === r.userId);
        return { id: r.id, kind: r.userId ? 'person' : 'link', userId: r.userId, name: u ? `${u.firstName} ${u.lastName}`.trim() : null, email: u?.email ?? null, access: r.access, expiresAt: r.expiresAt, expired: !!r.expiresAt && r.expiresAt <= now, createdAt: r.createdAt };
      }),
      people: meta.share.people,
      links: meta.share.linkMs !== null,
    };
  }

  async withPerson(actor: Actor, path: string, recordId: string, b: { userId?: unknown; access?: unknown }) {
    const meta = this.meta(path);
    if (!meta.share.people) throw new NotFoundException({ message: 'This is not shared with people', statusCode: 404 });
    const row = await this.editable(meta, actor, recordId);
    const userId = typeof b.userId === 'string' ? b.userId : '';
    const access = b.access === 'edit' ? 'edit' : 'view';
    const u = userId ? await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, isActive: true } }) : null;
    if (!u?.isActive || userId === actor.id) throw new BadRequestException({ message: 'Choose someone to share it with', statusCode: 400, errors: [{ path: ['userId'], message: 'Choose someone' }] });
    const ws = (meta.tenant ? row.workspaceId : meta.tenantRoot ? row.id : null) as string | null;
    // in a workspace app a record is shared inside its workspace only
    if (ws && !(await (this.prisma as any).appMember?.findUnique({ where: { workspaceId_userId: { workspaceId: ws, userId } } }))) {
      throw new BadRequestException({ message: 'They are not in this workspace: invite them first', statusCode: 400, errors: [{ path: ['userId'], message: 'Not in this workspace' }] });
    }
    await this.prisma.appShare.updateMany({ where: { entity: meta.name, recordId, userId, revokedAt: null }, data: { revokedAt: this.rt.now() } });
    const s = await this.prisma.appShare.create({ data: { entity: meta.name, recordId, workspaceId: ws, userId, access, createdById: actor.id } });
    this.rt.touched(meta.name);
    const label = meta.label.map((k) => row[k]).filter((x) => x !== null && x !== undefined && x !== '').join(' · ') || meta.name;
    await this.rt.notifications?.send(this.prisma as never, { users: [userId] }, { title: `${label} was shared with you`, entity: meta.name, recordId, kind: 'shares', actorId: actor.id });
    return { id: s.id, access };
  }

  async link(actor: Actor, path: string, recordId: string, b: { days?: unknown }) {
    const meta = this.meta(path);
    if (meta.share.linkMs === null) throw new NotFoundException({ message: 'Links are not available for this', statusCode: 404 });
    const row = await this.editable(meta, actor, recordId);
    const max = meta.share.linkMs;
    const asked = typeof b.days === 'number' && b.days > 0 ? b.days * 86_400_000 : max;
    const ms = Math.min(asked, max);
    const raw = randomBytes(24).toString('base64url');
    const s = await this.prisma.appShare.create({
      data: { entity: meta.name, recordId, workspaceId: (meta.tenant ? row.workspaceId : meta.tenantRoot ? row.id : null) as string | null, tokenHash: sha256(raw), access: 'view', expiresAt: new Date(this.rt.now().getTime() + ms), createdById: actor.id },
    });
    return { id: s.id, url: `${webUrl()}/shared/${raw}`, token: raw, expiresAt: s.expiresAt };
  }

  async revoke(actor: Actor, id: string) {
    const s = await this.prisma.appShare.findUnique({ where: { id } });
    if (!s || s.revokedAt) throw new NotFoundException({ message: 'No such share', statusCode: 404 });
    await this.editable(this.meta(s.entity), actor, s.recordId);
    await this.prisma.appShare.update({ where: { id }, data: { revokedAt: this.rt.now() } });
    this.rt.touched(s.entity);
    return { ok: true };
  }

  /** A record through a link: read only, the fields every role may see, nothing else. */
  async open(token: string) {
    const gone = () => new NotFoundException({ message: 'This link has expired or was taken back', statusCode: 404, code: 'LINK_EXPIRED' });
    if (!token || token.length < 16) throw gone();
    const s = await this.prisma.appShare.findUnique({ where: { tokenHash: sha256(token) } });
    if (!s || s.revokedAt || (s.expiresAt && s.expiresAt <= this.rt.now())) throw gone();
    const meta = this.meta(s.entity);
    const row = await (this.prisma as any)[meta.delegate].findUnique({ where: { id: s.recordId } });
    if (!row || (meta.trash && row.trashedAt)) throw gone();
    // a field any role is kept from is kept from a link too
    const hidden = new Set(Object.values(meta.hidden ?? {}).flat());
    const out: Record<string, unknown> = { id: row.id };
    for (const [k, f] of Object.entries(meta.fields)) {
      if (hidden.has(k) || f.type === 'secret' || f.type === 'relation') continue;
      out[k] = row[k];
    }
    if (meta.workflow) out.state = row.state;
    out.createdAt = row.createdAt;
    out.updatedAt = row.updatedAt;
    return { entity: meta.name, label: meta.label.map((k) => row[k]).filter((x: unknown) => x !== null && x !== undefined && x !== '').join(' · '), record: out, expiresAt: s.expiresAt };
  }
}

@Controller()
export class SharingController {
  constructor(private sharing: SharingService) {}

  @Public() @Get('shared/:token') open(@Param('token') token: string) {
    return this.sharing.open(token);
  }
  @Get('shares/:entity/:recordId') list(@CurrentUser() u: AuthUser, @Param('entity') entity: string, @Param('recordId') recordId: string) {
    return this.sharing.list(u, entity, recordId);
  }
  @Post('shares/:entity/:recordId/link') link(@CurrentUser() u: AuthUser, @Param('entity') entity: string, @Param('recordId') recordId: string, @Body() b: any) {
    return this.sharing.link(u, entity, recordId, b ?? {});
  }
  @Post('shares/:entity/:recordId') withPerson(@CurrentUser() u: AuthUser, @Param('entity') entity: string, @Param('recordId') recordId: string, @Body() b: any) {
    return this.sharing.withPerson(u, entity, recordId, b ?? {});
  }
  @Delete('shares/:id') revoke(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.sharing.revoke(u, id);
  }
}
