import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AppRegistry } from './registry';
import type { Actor, EntityMeta, Tx } from './types';

/**
 * Row ownership. A role listed in an entity's `scopes` only ever sees, edits
 * or acts on rows that belong to its principal (e.g. a CUSTOMER's own
 * Orders). Unowned rows answer 404 — never 403 — so ids can't be probed.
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

  /** Prisma where restricting `meta` to the actor's rows; `{}` when unrestricted. */
  async where(tx: Tx, meta: EntityMeta, actor: Actor): Promise<Record<string, unknown>> {
    const s = this.isScoped(meta, actor) ? meta.scopes[actor.role] : undefined;
    if (!s) return {};
    const pid = await this.principalId(tx, actor);
    if (!pid) return { id: '__no_principal__' };
    return { [s.fk]: pid };
  }

  async assertCanSee(tx: Tx, meta: EntityMeta, row: Record<string, unknown>, actor: Actor): Promise<void> {
    const s = this.isScoped(meta, actor) ? meta.scopes[actor.role] : undefined;
    if (!s) return;
    const pid = await this.principalId(tx, actor);
    if (!pid || row[s.fk] !== pid) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
  }

  /** For creates by a scoped role: the owner FK value to stamp (403 without a principal). */
  async ownerFor(tx: Tx, meta: EntityMeta, actor: Actor): Promise<{ fk: string; id: string } | null> {
    const s = this.isScoped(meta, actor) ? meta.scopes[actor.role] : undefined;
    if (!s || s.fk === 'id') return null;
    const pid = await this.principalId(tx, actor);
    if (!pid) throw new ForbiddenException({ message: 'Your account has no profile for this', statusCode: 403 });
    return { fk: s.fk, id: pid };
  }
}
