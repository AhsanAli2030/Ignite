import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Clock } from './clock';
import { fxOf, type Fx } from './fx';
import { AppRegistry } from './registry';
import type { Actor, EntityMeta, ScopeMeta, Tx } from './types';

/** A refusal that names the field it is about, so a form can show it there (S2). */
function notFoundAt(field: string, message: string): NotFoundException {
  return new NotFoundException({ message, statusCode: 404, errors: [{ path: [field], message }] });
}

/**
 * Who may see which rows and fields. One condition per entity and actor, `where`, that every read and every action
 * starts from: ownership (a CUSTOMER's own Orders; through a path of relations, or any of several: A2), the role's row
 * filter (A3), and later the workspace and the trash. Rows outside it answer 404 — never 403 — so ids can't be probed.
 *
 * Also: ids people send must name rows they could read (S2), fields a role may not see are taken out of what it
 * receives and can't be written by it (A4), and a role is notified only about records its people may read (S4).
 */
@Injectable()
export class ScopeService {
  private readonly fx: Fx;

  constructor(
    private registry: AppRegistry,
    clock: Clock,
  ) {
    this.fx = fxOf(registry, clock);
  }

  /** A role's row filter, its moment tokens ($now, $settings.x, $actor.id) filled in (L12). */
  private rowsFor(meta: EntityMeta, role: string, actorId?: string | null): Record<string, unknown> | undefined {
    const rows = meta.rows?.[role];
    return rows ? this.fx.resolve(rows, actorId) : undefined;
  }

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

  /** Anything at all restricts what this actor reads of this entity (a workspace, ownership or a row filter). */
  isRestricted(meta: EntityMeta, actor: Actor): boolean {
    return !actor.system && (!!meta.tenant || !!meta.tenantRoot || !!meta.trash || !!meta.scopes[actor.role] || !!meta.rows?.[actor.role]);
  }

  /** A1: the rows of the actor's workspace (a tenant entity), or that workspace itself; undefined when not tenanted. */
  tenantWhere(meta: EntityMeta, actor: Actor): Record<string, unknown> | undefined {
    if (actor.system) return undefined;
    if (meta.tenant) return { workspaceId: actor.ws ?? '__no_workspace__' };
    if (meta.tenantRoot) return { id: actor.ws ?? '__no_workspace__' };
    return undefined;
  }

  private owner(tx: Tx, s: ScopeMeta, actor: Actor): Promise<string | null> {
    return s.user ? Promise.resolve(actor.id) : this.principalId(tx, actor);
  }

  /** A path's condition: `{ appointment: { is: { patientId: pid } } }` for `appointment.patient`. */
  private pathWhere(p: { rels: readonly string[]; fk: string }, pid: string): Record<string, unknown> {
    return p.rels.reduceRight<Record<string, unknown>>((inner, rel) => ({ [rel]: { is: inner } }), { [p.fk]: pid });
  }

  /** Ownership alone: the rows of `meta` that belong to the actor's principal; `{}` when unrestricted. */
  private async ownerWhere(tx: Tx, meta: EntityMeta, actor: Actor, write = false): Promise<Record<string, unknown>> {
    const s = this.isScoped(meta, actor) ? meta.scopes[actor.role] : undefined;
    // a shared read (a feed's posts): every one of them reads it, only its owner changes it
    if (!s || (s.reads === 'all' && !write)) return {};
    if (s.through) return { [s.through.relation]: await this.where(tx, this.registry.entity(s.through.entity), actor) };
    const pid = await this.owner(tx, s, actor);
    if (!pid) return { id: '__no_principal__' };
    if (!s.paths?.length) return { [s.fk]: pid };
    const each = s.paths.map((p) => this.pathWhere(p, pid));
    return each.length === 1 ? each[0] : { OR: each };
  }

  /** Prisma where restricting `meta` to the rows the actor may see at all; `{}` when unrestricted. */
  async where(tx: Tx, meta: EntityMeta, actor: Actor, o: { trashed?: boolean; write?: boolean } = {}): Promise<Record<string, unknown>> {
    const and: Record<string, unknown>[] = [];
    // A1: only the workspace this request works in (nothing at all outside one)
    const ws = this.tenantWhere(meta, actor);
    if (ws) and.push(ws);
    // P5: what is in the trash is hidden from every read (the trash list asks for it instead)
    if (meta.trash) and.push(o.trashed ? { trashedAt: { not: null } } : { trashedAt: null });
    const base: Record<string, unknown>[] = [];
    const own = await this.ownerWhere(tx, meta, actor, !!o.write);
    if (Object.keys(own).length) base.push(own);
    const rows = !actor.system ? this.rowsFor(meta, actor.role, actor.id) : undefined;
    if (rows && Object.keys(rows).length) base.push(rows);
    // A5: what is shared with this person counts too, past their role's own ownership and row filter
    const shared = base.length && meta.share && this.registry.sharing ? await this.registry.sharing.sharedIds(tx, meta, actor) : [];
    if (shared.length) and.push({ OR: [base.length === 1 ? base[0] : { AND: base }, { id: { in: shared } }] });
    else and.push(...base);
    return and.length === 0 ? {} : and.length === 1 ? and[0] : { AND: and };
  }

  /** `write`: the caller is about to change, delete or move the row, so a shared read (`reads: "all"`) doesn't let them. */
  async assertCanSee(tx: Tx, meta: EntityMeta, row: Record<string, unknown>, actor: Actor, o: { write?: boolean } = {}): Promise<void> {
    if (!this.isRestricted(meta, actor)) return;
    const notFound = () => new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
    const s = this.isScoped(meta, actor) && (o.write || meta.scopes[actor.role].reads !== 'all') ? meta.scopes[actor.role] : undefined;
    // the plain case answers from the row itself
    if (s && !s.through && !s.paths?.length && !meta.rows?.[actor.role]) {
      const pid = await this.owner(tx, s, actor);
      if (!pid || row[s.fk] !== pid) throw notFound();
      return;
    }
    const mine = await (tx as any)[meta.delegate].findFirst({ where: { AND: [{ id: row.id }, await this.where(tx, meta, actor, { write: o.write })] }, select: { id: true } });
    if (!mine) throw notFound();
  }

  /** For creates by a scoped role: the owner FK value to stamp (403 without a principal). */
  async ownerFor(tx: Tx, meta: EntityMeta, actor: Actor): Promise<{ fk: string; id: string } | null> {
    const s = this.isScoped(meta, actor) ? meta.scopes[actor.role] : undefined;
    if (!s || s.fk === 'id' || s.through) return null;
    // several ways to own a row (A2): the first one, when it points straight at the principal, is the creator
    const fk = s.paths?.length ? (s.paths[0].direct ? s.paths[0].fk : '') : s.fk;
    if (!fk) return null;
    const pid = await this.owner(tx, s, actor);
    if (!pid) throw new ForbiddenException({ message: 'Your account has no profile for this', statusCode: 403 });
    return { fk, id: pid };
  }

  /** The keys a scoped role's update may not change (who owns the row). */
  ownerKeys(meta: EntityMeta, actor: Actor): string[] {
    const s = this.isScoped(meta, actor) ? meta.scopes[actor.role] : undefined;
    if (!s) return [];
    return [...new Set([s.fk, ...(s.paths ?? []).filter((p) => p.direct).map((p) => p.fk)].filter((k) => k && k !== 'id'))];
  }

  /** A part of something (an order's line, a booking's passenger) can only be added to the caller's own. */
  async assertOwnParent(tx: Tx, meta: EntityMeta, data: Record<string, unknown>, actor: Actor): Promise<void> {
    const s = this.isScoped(meta, actor) ? meta.scopes[actor.role] : undefined;
    if (!s?.through) return;
    // the parent must be one the caller owns; the refusal names the field (S2)
    if (!data[s.fk]) throw notFoundAt(s.through.relation, `${s.through.entity} not found`);
    await this.assertRef(tx, s.through.entity, data[s.fk], actor, s.through.relation);
  }

  /**
   * S2: every relation id in `data` must name a row the actor could read. A row of an entity that is restricted for
   * the actor (owned, filtered) answers 404 on the field, as if it didn't exist; unrestricted ones only have to exist.
   */
  async assertRefs(tx: Tx, meta: EntityMeta, data: Record<string, unknown>, actor: Actor): Promise<void> {
    if (actor.system) return;
    for (const [name, f] of Object.entries(meta.fields)) {
      if (f.type !== 'relation' || !f.fk || f.external || !f.target) continue;
      const value = data[f.fk];
      if (value === undefined || value === null || value === '') continue;
      // D11: a many-to-many list: every id in it
      if (f.many) {
        if (!Array.isArray(value)) continue;
        if (value.length > 200) throw new BadRequestException({ message: `${name}: at most 200`, statusCode: 400, errors: [{ path: [name], message: 'at most 200' }] });
        for (const id of new Set(value)) await this.assertRef(tx, f.target, String(id), actor, name);
        continue;
      }
      await this.assertRef(tx, f.target, String(value), actor, name);
    }
  }

  /** S2: one id someone sent (a relation, a `ref` input): a row they could read, matching `where` when given. */
  async assertRef(tx: Tx, entity: string, id: unknown, actor: Actor, field: string, where?: Record<string, unknown>): Promise<void> {
    if (id === undefined || id === null || id === '') return;
    const meta = this.registry.entities.get(entity);
    if (!meta) return;
    const and: Record<string, unknown>[] = [{ id: String(id) }];
    if (!actor.system) {
      const w = await this.where(tx, meta, actor);
      if (Object.keys(w).length) and.push(w);
    }
    if (where && Object.keys(where).length) and.push(where);
    const found = await (tx as any)[meta.delegate].findFirst({ where: { AND: and }, select: { id: true } });
    if (!found) throw notFoundAt(field, `${meta.name} not found`);
  }

  // ── A3: a role's row filter on writes ─────────────────────────────────────────

  /** The literal equalities of the actor's row filter: filled in on create, frozen on update (`{ internal: false }`). */
  rowStamp(meta: EntityMeta, actor: Actor): Record<string, unknown> {
    const rows = !actor.system ? this.rowsFor(meta, actor.role, actor.id) : undefined;
    if (!rows) return {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rows)) if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) out[k] = v;
    return out;
  }

  // ── A4: fields a role may not see or set ──────────────────────────────────────

  hiddenFor(meta: EntityMeta, actor: Actor): readonly string[] {
    return actor.system ? [] : (meta.hidden?.[actor.role] ?? []);
  }

  lockedFor(meta: EntityMeta, actor: Actor): readonly string[] {
    return actor.system ? [] : (meta.locked?.[actor.role] ?? []);
  }

  /** Refuse a write that sets a field the actor may not set (named, so the form can show it there). */
  assertWritable(meta: EntityMeta, actor: Actor, data: Record<string, unknown>): void {
    for (const k of this.lockedFor(meta, actor)) {
      if (data[k] === undefined) continue;
      const message = `You can't change ${k.replace(/Id$/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()}`;
      throw new ForbiddenException({ message, statusCode: 403, errors: [{ path: [k], message }] });
    }
  }

  /** A row (and the children a detail read includes) without the fields the actor may not see. */
  strip<T>(meta: EntityMeta, actor: Actor, row: T): T {
    if (!row || typeof row !== 'object' || actor.system) return row;
    const hidden = this.hiddenFor(meta, actor);
    const out: any = { ...(row as any) };
    for (const k of hidden) delete out[k];
    // a quiz's right answers are for the people who may change the form, never for those taking it
    if (!meta.access.update.includes(actor.role)) {
      for (const [k, f] of Object.entries(meta.fields)) {
        const v = out[k] as { questions?: Record<string, unknown>[] } | null | undefined;
        if (f.kind === 'form' && v && Array.isArray(v.questions)) out[k] = { ...v, questions: v.questions.map(({ answer: _a, ...q }) => q) };
      }
    }
    for (const [key, child] of Object.entries(meta.includeEntities ?? {})) {
      const cm = this.registry.entities.get(child);
      const v = out[key];
      if (!cm || v == null) continue;
      out[key] = Array.isArray(v) ? v.map((c) => this.strip(cm, actor, c)) : this.strip(cm, actor, v);
    }
    return out;
  }

  // ── S4: who of a role may read a record ───────────────────────────────────────

  /**
   * The users of `role` who may read `entity` row `recordId`: `'all'` when nothing restricts the role (every user of
   * it), otherwise their ids (the row's owners); none when the row is outside the role's filter.
   */
  async audience(tx: Tx, entity: string, recordId: string, role: string): Promise<'all' | string[]> {
    const meta = this.registry.entities.get(entity);
    if (!meta) return 'all';
    // a row filter naming who is asking ($actor.id) can't be judged for a whole role: the owners decide below
    const rows = meta.rows?.[role] && !JSON.stringify(meta.rows[role]).includes('$actor.id') ? this.rowsFor(meta, role) : undefined;
    if (rows && !(await (tx as any)[meta.delegate].findFirst({ where: { AND: [{ id: recordId }, rows] }, select: { id: true } }))) return [];
    const s = meta.scopes[role];
    if (!s || s.reads === 'all') return 'all';
    const owners = await this.ownersOf(tx, meta, recordId, role);
    if (s.user) return owners;
    const p = this.registry.principals.get(role);
    if (!p || !owners.length) return [];
    const accounts: Record<string, unknown>[] = await (tx as any)[p.delegate].findMany({ where: { id: { in: owners } }, select: { [p.userFk]: true } });
    return [...new Set(accounts.map((a) => a[p.userFk]).filter(Boolean).map(String))];
  }

  /** The principal ids (or, for a straight-to-the-account scope, user ids) that own a row, following the scope's paths. */
  private async ownersOf(tx: Tx, meta: EntityMeta, recordId: string, role: string, depth = 0): Promise<string[]> {
    const s = meta.scopes[role];
    if (!s || depth > 8) return [];
    const db = (tx as any)[meta.delegate];
    if (s.fk === 'id' && !s.through && !s.paths?.length) return [recordId];
    if (s.through) {
      const row = await db.findUnique({ where: { id: recordId }, select: { [s.fk]: true } });
      const parentId = row?.[s.fk];
      return parentId ? this.ownersOf(tx, this.registry.entity(s.through.entity), String(parentId), role, depth + 1) : [];
    }
    const paths = s.paths?.length ? s.paths : [{ rels: [] as readonly string[], fk: s.fk, direct: true }];
    const out: string[] = [];
    for (const path of paths) {
      const select = path.rels.reduceRight<Record<string, unknown>>((inner, rel) => ({ [rel]: { select: inner } }), { [path.fk]: true });
      let cur: any = await db.findUnique({ where: { id: recordId }, select });
      for (const rel of path.rels) cur = cur?.[rel];
      if (cur?.[path.fk]) out.push(String(cur[path.fk]));
    }
    return [...new Set(out)];
  }
}
