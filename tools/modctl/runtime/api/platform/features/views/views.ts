/**
 * P12: saved views of a list. Someone keeps a list's filters, columns and order under a name; shared, everyone who may
 * read the list sees it too (in a workspace app, everyone in the same workspace). Only its owner changes or removes it.
 *
 *   GET    /views?entity=Task       mine and the shared ones
 *   POST   /views { entity, name, query, shared? }
 *   PATCH  /views/:id { name?, query?, shared? }
 *   DELETE /views/:id
 */
import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Injectable, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../../../common/decorators/current-user.decorator';
import { PrismaService } from '../../../prisma/prisma.service';
import { AppRegistry } from '../../registry';
import type { Actor } from '../../types';

const bad = (path: string, message: string) => new BadRequestException({ message, statusCode: 400, errors: [{ path: [path], message }] });

@Injectable()
export class ViewsService {
  constructor(
    private prisma: PrismaService,
    private registry: AppRegistry,
  ) {}

  private entity(name: unknown, actor: Actor): string {
    const meta = [...this.registry.entities.values()].find((m) => m.name === name || m.path === name);
    if (!meta) throw bad('entity', 'No such list');
    if (!meta.access.list.includes(actor.role)) throw new ForbiddenException({ message: 'You cannot read this list', statusCode: 403 });
    return meta.name;
  }

  private query(v: unknown): object {
    if (!v || typeof v !== 'object' || Array.isArray(v) || JSON.stringify(v).length > 8000) throw bad('query', 'A view keeps a small object of filters, columns and order');
    return v as object;
  }

  async list(actor: Actor, entity: string) {
    const name = this.entity(entity, actor);
    const rows = await this.prisma.appSavedView.findMany({
      where: { entity: name, OR: [{ ownerId: actor.id }, { shared: true, workspaceId: actor.ws ?? null }] },
      orderBy: [{ shared: 'asc' }, { name: 'asc' }],
      take: 100,
    });
    const owners = [...new Set(rows.filter((r) => r.ownerId !== actor.id).map((r) => r.ownerId))];
    const names = new Map((await this.prisma.user.findMany({ where: { id: { in: owners } }, select: { id: true, firstName: true, lastName: true } })).map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim()]));
    return { data: rows.map((r) => ({ id: r.id, name: r.name, shared: r.shared, query: r.query, mine: r.ownerId === actor.id, owner: r.ownerId === actor.id ? null : (names.get(r.ownerId) ?? null), updatedAt: r.updatedAt })) };
  }

  async create(actor: Actor, b: { entity?: unknown; name?: unknown; query?: unknown; shared?: unknown }) {
    const entity = this.entity(b.entity, actor);
    const name = typeof b.name === 'string' ? b.name.trim().slice(0, 80) : '';
    if (!name) throw bad('name', 'Name the view');
    return this.prisma.appSavedView.create({ data: { entity, name, ownerId: actor.id, workspaceId: actor.ws ?? null, shared: b.shared === true, query: this.query(b.query) as never } });
  }

  private async mine(actor: Actor, id: string) {
    const v = await this.prisma.appSavedView.findUnique({ where: { id } });
    if (!v || (v.ownerId !== actor.id && !(v.shared && v.workspaceId === (actor.ws ?? null)))) throw new NotFoundException({ message: 'No such view', statusCode: 404 });
    if (v.ownerId !== actor.id) throw new ForbiddenException({ message: 'Only the person who made this view changes it', statusCode: 403 });
    return v;
  }

  async update(actor: Actor, id: string, b: { name?: unknown; query?: unknown; shared?: unknown }) {
    await this.mine(actor, id);
    const data: Record<string, unknown> = {};
    if (b.name !== undefined) {
      const name = typeof b.name === 'string' ? b.name.trim().slice(0, 80) : '';
      if (!name) throw bad('name', 'Name the view');
      data.name = name;
    }
    if (b.query !== undefined) data.query = this.query(b.query);
    if (b.shared !== undefined) data.shared = b.shared === true;
    return this.prisma.appSavedView.update({ where: { id }, data });
  }

  async remove(actor: Actor, id: string) {
    await this.mine(actor, id);
    await this.prisma.appSavedView.delete({ where: { id } });
    return { ok: true };
  }
}

@Controller('views')
export class ViewsController {
  constructor(private views: ViewsService) {}

  @Get() list(@CurrentUser() u: AuthUser, @Query('entity') entity: string) {
    return this.views.list(u, entity);
  }
  @Post() create(@CurrentUser() u: AuthUser, @Body() b: any) {
    return this.views.create(u, b ?? {});
  }
  @Patch(':id') update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: any) {
    return this.views.update(u, id, b ?? {});
  }
  @Delete(':id') remove(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.views.remove(u, id);
  }
}
