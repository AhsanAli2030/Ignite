import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AppRegistry } from './registry';
import type { Actor, EntityMeta, ScopeMeta, Tx } from './types';

/**
 * Row ownership. A role listed in an entity's `scopes` only ever sees, edits
 * or acts on rows that belong to its principal (e.g. a CUSTOMER's own
 * Orders), or to something it owns (that Order's lines). Unowned rows answer
 * 404 — never 403 — so ids can't be probed.
 */
@Injectable()
export class ScopeService {
  constructor(private registry: AppRegistry) {}

  /** The signed-in user's principal row id for their role (e.g. Customer.id), or null. */
  async principalId(tx: Tx, actor: Actor): Promise<string | null> {
    const p = this.registry.principals.get(actor.role);
    if (!p) return null;
    const row = await (tx as any)[p.delegate].findFirst({ where: { [p.userFk]: actor.id }, select: { id: true } });
    return row?.id ?? null;
  }

  /** The caller's principal row; with `entity`, null unless the caller's role is principal-bound to it. */
  async principalRow(tx: Tx, actor: Actor, entity?: string): Promise<any | null> {
    const p = this.registry.principals.get(actor.role);
    if (!p || (entity !== undefined && p.entity !== entity)) return null;
    return (tx as any)[p.delegate].findFirst({ where: { [p.userFk]: actor.id } });
  }

  isScoped(meta: EntityMeta, actor: Actor): boolean {
    return !actor.system && !!meta.scopes[actor.role];
  }

  private owner(tx: Tx, s: ScopeMeta, actor: Actor): Promise<string | null> {
    return s.user ? Promise.resolve(actor.id) : this.principalId(tx, actor);
  }

  /** Prisma where restricting `meta` to the actor's rows; `{}` when unrestricted. */
  async where(tx: Tx, meta: EntityMeta, actor: Actor): Promise<Record<string, unknown>> {
    const s = this.isScoped(meta, actor) ? meta.scopes[actor.role] : undefined;
    if (!s) return {};
    if (s.through) return { [s.through.relation]: await this.where(tx, this.registry.entity(s.through.entity), actor) };
    const pid = await this.owner(tx, s, actor);
    if (!pid) return { id: '__no_principal__' };
    return { [s.fk]: pid };
  }

  async assertCanSee(tx: Tx, meta: EntityMeta, row: Record<string, unknown>, actor: Actor): Promise<void> {
    const s = this.isScoped(meta, actor) ? meta.scopes[actor.role] : undefined;
    if (!s) return;
    const notFound = () => new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
    if (s.through) {
      const mine = await (tx as any)[meta.delegate].findFirst({ where: { id: row.id, ...(await this.where(tx, meta, actor)) }, select: { id: true } });
      if (!mine) throw notFound();
      return;
    }
    const pid = await this.owner(tx, s, actor);
    if (!pid || row[s.fk] !== pid) throw notFound();
  }

  /** For creates by a scoped role: the owner FK value to stamp (403 without a principal). */
  async ownerFor(tx: Tx, meta: EntityMeta, actor: Actor): Promise<{ fk: string; id: string } | null> {
    const s = this.isScoped(meta, actor) ? meta.scopes[actor.role] : undefined;
    if (!s || s.fk === 'id' || s.through) return null;
    const pid = await this.owner(tx, s, actor);
    if (!pid) throw new ForbiddenException({ message: 'Your account has no profile for this', statusCode: 403 });
    return { fk: s.fk, id: pid };
  }

  /** A part of something (an order's line, a booking's passenger) can only be added to the caller's own. */
  async assertOwnParent(tx: Tx, meta: EntityMeta, data: Record<string, unknown>, actor: Actor): Promise<void> {
    const s = this.isScoped(meta, actor) ? meta.scopes[actor.role] : undefined;
    if (!s?.through) return;
    const parent = this.registry.entity(s.through.entity);
    const row = data[s.fk] ? await (tx as any)[parent.delegate].findUnique({ where: { id: String(data[s.fk]) } }) : null;
    if (!row) throw new NotFoundException({ message: `${parent.name} not found`, statusCode: 404 });
    await this.assertCanSee(tx, parent, row, actor);
  }
}
