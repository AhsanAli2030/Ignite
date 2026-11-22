/**
 * P5: the trash. An entity with `trash` keeps what is deleted (hidden from every read) until it is restored or the
 * trash is emptied — by hand, or by itself once rows are older than the entity's `trash` duration.
 *
 *   GET    /trash/:entity            what is in an entity's trash (newest first), for the roles that may delete it
 *   POST   /trash/:entity/:id/restore  back where it was, with the children that went in with it
 *   DELETE /trash/:entity/:id        gone for good
 */
import { Controller, Delete, ForbiddenException, Get, Injectable, Logger, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { AppRegistry } from './registry';
import { Runtime } from './runtime';
import { ScopeService } from './scope';
import { TX_OPTS, withTxRetry } from './tx';
import type { Actor, EntityMeta } from './types';

@Injectable()
export class TrashService {
  private readonly log = new Logger('Trash');

  constructor(
    private prisma: PrismaService,
    private registry: AppRegistry,
    private rt: Runtime,
    private scope: ScopeService,
  ) {
    rt.workers.push({ name: 'trash', run: (asOf) => this.empty(asOf) });
  }

  private meta(path: string, actor: Actor): EntityMeta {
    const meta = [...this.registry.entities.values()].find((m) => m.path === path || m.name === path);
    if (!meta?.trash) throw new NotFoundException({ message: 'This has no trash', statusCode: 404 });
    if (!meta.access.delete.includes(actor.role) || actor.deny?.includes(`${meta.name}:delete`)) throw new ForbiddenException({ message: 'You are not allowed to do that', statusCode: 403 });
    return meta;
  }

  async list(actor: Actor, path: string, q: { limit?: string }) {
    const meta = this.meta(path, actor);
    const where = await this.scope.where(this.prisma as never, meta, actor, { trashed: true });
    const rows: any[] = await (this.prisma as any)[meta.delegate].findMany({ where, orderBy: [{ trashedAt: 'desc' }, { id: 'asc' }], take: Math.min(Math.max(Number(q.limit) || 50, 1), 200) });
    const by = [...new Set(rows.map((r) => r.trashedById).filter(Boolean))] as string[];
    const names = new Map((await this.prisma.user.findMany({ where: { id: { in: by } }, select: { id: true, firstName: true, lastName: true } })).map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim()]));
    return {
      data: rows.map((r) => this.scope.strip(meta, actor, { ...r, label: meta.label.map((k) => r[k]).filter((x) => x !== null && x !== undefined && x !== '').join(' · ') || r.id, trashedBy: r.trashedById ? (names.get(r.trashedById) ?? null) : null })),
      keepDays: meta.trash!.keepMs ? Math.round(meta.trash!.keepMs / 86_400_000) : null,
    };
  }

  private async trashed(actor: Actor, meta: EntityMeta, id: string) {
    const where = await this.scope.where(this.prisma as never, meta, actor, { trashed: true });
    const row = await (this.prisma as any)[meta.delegate].findFirst({ where: { AND: [{ id }, where] } });
    if (!row) throw new NotFoundException({ message: `${meta.name} is not in the trash`, statusCode: 404 });
    return row;
  }

  async restore(actor: Actor, path: string, id: string) {
    const meta = this.meta(path, actor);
    await this.trashed(actor, meta, id);
    return withTxRetry(() => this.prisma.$transaction((tx) => this.rt.write.restore(tx as never, { actor, depth: 0, cause: 'crud' }, meta.name, id), TX_OPTS));
  }

  async purge(actor: Actor, path: string, id: string) {
    const meta = this.meta(path, actor);
    await this.trashed(actor, meta, id);
    await withTxRetry(() => this.prisma.$transaction((tx) => this.rt.write.delete(tx as never, { actor, depth: 0, cause: 'crud' }, meta.name, id, undefined, { purge: true }), TX_OPTS));
    return { ok: true };
  }

  /** Rows older than their entity's trash duration, gone for good (at most 500 per entity per tick). */
  async empty(asOf: Date): Promise<number> {
    let n = 0;
    for (const meta of this.registry.entities.values()) {
      if (!meta.trash?.keepMs) continue;
      const before = new Date(asOf.getTime() - meta.trash.keepMs);
      const old: { id: string }[] = await (this.prisma as any)[meta.delegate].findMany({ where: { trashedAt: { lt: before } }, select: { id: true }, take: 500 });
      for (const r of old) {
        try {
          await this.prisma.$transaction((tx) => this.rt.write.delete(tx as never, { actor: { id: 'system', role: 'SYSTEM', system: true }, depth: 0, cause: 'trash' }, meta.name, r.id, undefined, { purge: true }), TX_OPTS);
          n++;
        } catch (err) {
          this.log.warn(`${meta.name} ${r.id} could not be emptied from the trash: ${(err as Error).message}`);
        }
      }
    }
    return n;
  }
}

@Controller('trash')
export class TrashController {
  constructor(private trash: TrashService) {}

  @Get(':entity') list(@CurrentUser() u: AuthUser, @Param('entity') entity: string, @Query() q: { limit?: string }) {
    return this.trash.list(u, entity, q);
  }
  @Post(':entity/:id/restore') restore(@CurrentUser() u: AuthUser, @Param('entity') entity: string, @Param('id') id: string) {
    return this.trash.restore(u, entity, id);
  }
  @Delete(':entity/:id') purge(@CurrentUser() u: AuthUser, @Param('entity') entity: string, @Param('id') id: string) {
    return this.trash.purge(u, entity, id);
  }
}
