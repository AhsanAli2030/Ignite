import { Controller, ForbiddenException, Get, Injectable, NotFoundException, Query } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../../../common/decorators/current-user.decorator';
import { PrismaService } from '../../../prisma/prisma.service';
import { Clock } from '../../clock';
import { requestInfo } from '../../context';
import { AppRegistry } from '../../registry';
import { ScopeService } from '../../scope';
import type { EntityMeta, Tx } from '../../types';
import { WriteGateway, type WriteCtx, type WritePlugin } from '../../write';

/** Columns every row has, which say nothing about what someone changed. */
const NOISE = new Set(['id', 'createdAt', 'updatedAt', 'createdById', 'updatedById']);

/** A value as the log keeps it: dates as ISO strings, numbers (Decimal, BigInt) as numbers or strings. */
function plain(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'bigint') return Number.isSafeInteger(Number(v)) ? Number(v) : v.toString();
  if (v !== null && typeof v === 'object' && typeof (v as { toFixed?: unknown }).toFixed === 'function' && !Array.isArray(v)) return Number(v);
  return v ?? null;
}

const same = (a: unknown, b: unknown) => JSON.stringify(plain(a)) === JSON.stringify(plain(b));

/**
 * P3: the audit log. Every write to an entity with `"audit": "log"` — by a person, a workflow, a timer, a sign-up —
 * leaves one row: who, when, from where, what caused it, and each field that changed (before → after). It is written
 * in the same transaction as the change, so a rolled-back change leaves no entry.
 */
@Injectable()
export class AuditService implements WritePlugin {
  readonly name = 'audit';

  constructor(
    write: WriteGateway,
    private clock: Clock,
  ) {
    write.use(this);
  }

  private changes(old: any, row: any): Record<string, [unknown, unknown]> {
    const out: Record<string, [unknown, unknown]> = {};
    const keys = new Set([...Object.keys(old ?? {}), ...Object.keys(row ?? {})]);
    for (const k of keys) {
      if (NOISE.has(k)) continue;
      const a = old?.[k];
      const b = row?.[k];
      if (old && same(a, b)) continue;
      if (!old && (b === null || b === undefined)) continue;
      out[k] = [plain(a), plain(b)];
    }
    return out;
  }

  private async log(tx: Tx, ctx: WriteCtx, meta: EntityMeta, recordId: string, action: string, changes: Record<string, unknown>): Promise<void> {
    const info = requestInfo();
    await (tx as any).appAudit.create({
      data: {
        entity: meta.name,
        recordId,
        action,
        actorId: ctx.actor.system ? null : ctx.actor.id,
        actorRole: ctx.actor.role,
        cause: ctx.cause ? String(ctx.cause).slice(0, 191) : null,
        changes,
        ip: info.ip ?? null,
        createdAt: this.clock.now(),
      },
    });
  }

  async afterWrite(tx: Tx, ctx: WriteCtx, meta: EntityMeta, row: any, old: any, op: 'create' | 'update'): Promise<void> {
    const changes = this.changes(op === 'create' ? null : old, row);
    if (op === 'update' && !Object.keys(changes).length) return;
    await this.log(tx, ctx, meta, row.id, op, changes);
  }

  async afterDelete(tx: Tx, ctx: WriteCtx, meta: EntityMeta, old: any): Promise<void> {
    const snapshot = Object.fromEntries(Object.entries(old ?? {}).filter(([k]) => !NOISE.has(k)).map(([k, v]) => [k, [plain(v), null]]));
    await this.log(tx, ctx, meta, old.id, 'delete', snapshot);
  }
}

/**
 * `GET /audit?entity=Order&recordId=…`: a record's history, newest first, for whoever may read the record. Fields the
 * reader may not see are left out of each entry, and an entry that only changed such fields is left out altogether.
 */
@Controller('audit')
export class AuditController {
  constructor(
    private prisma: PrismaService,
    private registry: AppRegistry,
    private scope: ScopeService,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query('entity') entity: string, @Query('recordId') recordId: string, @Query('limit') limit?: string) {
    const meta = entity ? this.registry.entities.get(entity) : undefined;
    if (!meta || !meta.plugins?.includes('audit')) throw new NotFoundException({ message: 'No history for that', statusCode: 404 });
    if (!meta.access.detail.includes(user.role)) throw new ForbiddenException({ message: 'You are not allowed to do that', statusCode: 403 });
    const row = await (this.prisma as any)[meta.delegate].findUnique({ where: { id: String(recordId ?? '') } });
    if (!row) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
    await this.scope.assertCanSee(this.prisma as unknown as Tx, meta, row, user);
    const hidden = new Set(this.scope.hiddenFor(meta, user));
    const take = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const entries: any[] = await (this.prisma as any).appAudit.findMany({ where: { entity: meta.name, recordId: row.id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take });
    const ids = [...new Set(entries.map((e) => e.actorId).filter(Boolean))] as string[];
    const people = ids.length ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, firstName: true, lastName: true } }) : [];
    const name = new Map(people.map((p) => [p.id, `${p.firstName} ${p.lastName}`.trim()]));
    return entries
      .map((e) => {
        const changes = Object.fromEntries(Object.entries((e.changes ?? {}) as Record<string, unknown>).filter(([k]) => !hidden.has(k)));
        return { id: e.id, action: e.action, at: e.createdAt, actorId: e.actorId, actorName: e.actorId ? (name.get(e.actorId) ?? 'Unknown') : 'System', cause: e.cause, changes };
      })
      .filter((e) => e.action !== 'update' || Object.keys(e.changes).length);
  }
}
