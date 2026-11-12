import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AttachmentService } from './attachments';
import { RANK_MAX, between, spread } from './rank';
import { AppRegistry } from './registry';
import { Runtime } from './runtime';
import { ScopeService } from './scope';
import { TX_OPTS, withTxRetry } from './tx';
import type { Actor, EntityMeta, Paginated, StepCtx, Tx } from './types';
import { WorkflowEngine } from './workflow';

type Query = Record<string, string | undefined>;
type Op = 'list' | 'detail' | 'create' | 'update' | 'delete' | 'options';

function zodMessage(err: unknown): string {
  const issues = (err as { issues?: { path: PropertyKey[]; message: string }[] })?.issues;
  if (!issues?.length) return 'Invalid input';
  return issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join('; ');
}

const csv = (v?: string) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);
const USER_LABEL = ['firstName', 'lastName'];

/**
 * Generic, metadata-driven CRUD for every exposed entity: access per
 * operation, ownership scoping, the list query contract (search, facets,
 * relation filters, date range, sort, pagination), summaries for dashboards,
 * public (anonymous) projections, and writes that run invariants + hooks in
 * the same transaction.
 */
@Injectable()
export class CrudService {
  constructor(
    private prisma: PrismaService,
    private registry: AppRegistry,
    private scope: ScopeService,
    private rt: Runtime,
    private workflows: WorkflowEngine,
    private files: AttachmentService,
  ) {}

  private db(tx: Tx | PrismaService, meta: EntityMeta): any {
    return (tx as any)[meta.delegate];
  }

  private allow(meta: EntityMeta, op: Op, actor: Actor): void {
    if (!meta.access[op].includes(actor.role)) throw new ForbiddenException({ message: 'You are not allowed to do that', statusCode: 403 });
  }

  // ── labels ────────────────────────────────────────────────────────────────

  labelOf(entity: string | 'User', obj: Record<string, unknown> | null | undefined): string {
    if (!obj) return '';
    const fields = entity === 'User' ? USER_LABEL : (this.registry.entities.get(entity)?.label ?? ['id']);
    const text = fields
      .map((f) => obj[f])
      .filter((v) => v !== null && v !== undefined && v !== '')
      .map((v) => (v instanceof Date ? this.dateInLabel(v) : v))
      .join(' ');
    return text || String(obj.email ?? obj.id ?? '');
  }

  /** A date in a record's name reads as a date. Midnight UTC is how a date with no time is stored. */
  private dateInLabel(d: Date): string {
    const dateOnly = d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0;
    return dateOnly
      ? d.toLocaleDateString(this.registry.locale, { dateStyle: 'medium', timeZone: 'UTC' })
      : d.toLocaleString(this.registry.locale, { dateStyle: 'medium', timeStyle: 'short' });
  }

  relationInclude(meta: EntityMeta): Record<string, unknown> {
    const inc: Record<string, unknown> = {};
    for (const [name, rel] of Object.entries(meta.relations)) inc[name] = { select: { id: true, ...rel.select } };
    return inc;
  }

  decorate(meta: EntityMeta, row: any): any {
    if (!row) return row;
    const out: any = { ...row, _label: this.labelOf(meta.name, row) };
    for (const [name, rel] of Object.entries(meta.relations)) {
      if (out[name] && typeof out[name] === 'object') out[name] = { ...out[name], _label: this.labelOf(rel.target, out[name]) };
    }
    return out;
  }

  /** Children from `detail.include`: label their own relations too. */
  private decorateDetail(meta: EntityMeta, row: any): any {
    const out = this.decorate(meta, row);
    for (const key of Object.keys(meta.detailInclude)) {
      const childEntity = this.childEntity(meta, key);
      const val = out[key];
      if (!childEntity || val == null) continue;
      const childMeta = this.registry.entities.get(childEntity);
      if (!childMeta) continue;
      out[key] = Array.isArray(val) ? val.map((c) => this.decorate(childMeta, c)) : this.decorate(childMeta, val);
    }
    return out;
  }

  private childEntity(meta: EntityMeta, key: string): string | undefined {
    return meta.includeEntities[key];
  }

  // ── list / summary ────────────────────────────────────────────────────────

  private async listWhere(meta: EntityMeta, actor: Actor | null, q: Query, tx: Tx | PrismaService = this.prisma) {
    const and: Record<string, unknown>[] = [];
    if (actor) {
      const sw = await this.scope.where(tx as Tx, meta, actor);
      if (Object.keys(sw).length) and.push(sw);
    }
    const states = csv(q.state);
    if (states.length) {
      if (!meta.workflow) throw new BadRequestException({ message: `${meta.name} has no state`, statusCode: 400 });
      const bad = states.filter((s) => !meta.workflow!.states.includes(s));
      if (bad.length) throw new BadRequestException({ message: `unknown state(s): ${bad.join(', ')}`, statusCode: 400 });
      and.push({ state: { in: states } });
    }
    const text = q.q?.trim();
    if (text && meta.search.length) {
      const or: Record<string, unknown>[] = [];
      for (const f of meta.search) {
        const rel = meta.relations[f];
        if (rel) {
          const fields = rel.target === 'User' ? [...USER_LABEL, 'email'] : rel.label;
          for (const lf of fields) or.push({ [f]: { [lf]: { contains: text } } });
        } else or.push({ [f]: { contains: text } });
      }
      and.push({ OR: or });
    }
    for (const f of meta.facets.enums) {
      const vals = csv(q[f]);
      if (!vals.length) continue;
      const allowed = meta.fields[f]?.values ?? [];
      const bad = vals.filter((v) => !allowed.includes(v));
      if (bad.length) throw new BadRequestException({ message: `unknown ${f}: ${bad.join(', ')}`, statusCode: 400 });
      and.push({ [f]: { in: vals } });
    }
    for (const f of meta.facets.booleans) {
      if (q[f] === 'true' || q[f] === 'false') and.push({ [f]: q[f] === 'true' });
    }
    // one id, or a comma list (the links of the tasks a chart shows)
    for (const fk of meta.facets.fks) {
      const ids = csv(q[fk]);
      if (ids.length > 200) throw new BadRequestException({ message: `at most 200 ${fk} values`, statusCode: 400 });
      if (ids.length === 1) and.push({ [fk]: ids[0] });
      else if (ids.length > 1) and.push({ [fk]: { in: ids } });
    }
    for (const k of meta.facets.keys ?? []) {
      const raw = q[k];
      if (!raw) continue;
      const value = meta.fields[k]?.type === 'int' ? Number(raw) : raw;
      if (typeof value === 'number' && !Number.isInteger(value)) throw new BadRequestException({ message: `${k} must be a whole number`, statusCode: 400 });
      and.push({ [k]: value });
    }
    const dateField = meta.dateField ?? 'createdAt';
    const range: Record<string, Date> = {};
    Object.assign(range, this.dateRange(q));
    // a calendar asks for the days it shows by the field that places a row on it (a booking's start), whatever the entity's date field is
    const by = typeof q.rangeBy === 'string' && ['date', 'datetime'].includes(String(meta.fields[q.rangeBy]?.type)) ? q.rangeBy : dateField;
    const end = typeof q.rangeEnd === 'string' && q.rangeEnd ? q.rangeEnd : undefined;
    if (end && !['date', 'datetime'].includes(String(meta.fields[end]?.type))) throw new BadRequestException({ message: `rangeEnd must be a date field`, statusCode: 400 });
    if (Object.keys(range).length && end) {
      // what overlaps the window: it starts before the window ends and ends after it starts (an open end counts
      // from its start; a required end can't be open, and Prisma refuses `null` on it)
      if (range.lte) and.push({ [by]: { lte: range.lte } });
      if (range.gte) {
        const ends = { [end]: { gte: range.gte } };
        and.push(meta.fields[end]?.optional ? { OR: [ends, { AND: [{ [end]: null }, { [by]: { gte: range.gte } }] }] } : ends);
      }
    } else if (Object.keys(range).length) and.push({ [by]: range });
    if (q.period && q.period !== 'all') and.push({ [dateField]: { gte: this.periodStart(q.period) } });
    if (actor && q.own === '1' && meta.audit) and.push({ createdById: actor.id });
    and.push(...this.declaredFilters(meta, q, false));
    return and.length ? { AND: and } : {};
  }

  /**
   * The entity's declared filters (`ui.filters`) present in the query, as Prisma conditions. An empty
   * param is ignored; a value of the wrong type is a 400. Public reads only use filters on public fields.
   */
  private declaredFilters(meta: EntityMeta, q: Query, publicOnly: boolean): Record<string, unknown>[] {
    const out: Record<string, unknown>[] = [];
    for (const [param, f] of Object.entries(meta.filters ?? {})) {
      if (publicOnly && !f.public) continue;
      const raw = q[param];
      if (raw === undefined || raw === '') continue;
      const one = (v: string): unknown => {
        if (f.type === 'int' || f.type === 'money') {
          if (!/^-?\d+$/.test(v)) throw new BadRequestException({ message: `${param} must be a whole number`, statusCode: 400 });
          return Number(v);
        }
        if (f.type === 'date' || f.type === 'datetime') {
          const d = new Date(v);
          if (Number.isNaN(d.getTime())) throw new BadRequestException({ message: `${param} must be a date`, statusCode: 400 });
          return d;
        }
        if (f.type === 'boolean') {
          if (v !== 'true' && v !== 'false') throw new BadRequestException({ message: `${param} must be true or false`, statusCode: 400 });
          return v === 'true';
        }
        if (f.type === 'enum') {
          const allowed = meta.fields[f.field]?.values ?? [];
          if (!allowed.includes(v)) throw new BadRequestException({ message: `unknown ${param}: ${v}`, statusCode: 400 });
        }
        return v;
      };
      if (f.op === 'in') {
        const vals = [...new Set(csv(raw).map(one))];
        // a yes/no field has no `in` in Prisma: one value is that value, both values are no condition
        if (f.type === 'boolean') {
          if (vals.length === 1) out.push({ [f.field]: vals[0] });
        } else if (vals.length) out.push({ [f.field]: { in: vals } });
      } else out.push({ [f.field]: f.op === 'eq' ? one(raw) : { [f.op]: one(raw) } });
    }
    return out;
  }

  /** `from` / `to` query params (ISO dates) as a Prisma range; an unparseable date is a 400. */
  private dateRange(q: Query): Record<string, Date> {
    const range: Record<string, Date> = {};
    for (const [param, op] of [['from', 'gte'], ['to', 'lte']] as const) {
      const raw = q[param];
      if (!raw) continue;
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) throw new BadRequestException({ message: `invalid ${param} date`, statusCode: 400 });
      range[op] = d;
    }
    return range;
  }

  /** Start of `today` / `7d` / `30d` (UTC midnight, platform clock). */
  private periodStart(period: string): Date {
    const days = period === 'today' ? 0 : period === '7d' ? 7 : period === '30d' ? 30 : -1;
    if (days < 0) throw new BadRequestException({ message: 'period must be today|7d|30d|all', statusCode: 400 });
    const since = this.rt.now();
    since.setUTCHours(0, 0, 0, 0);
    since.setUTCDate(since.getUTCDate() - days);
    return since;
  }

  private orderBy(meta: EntityMeta, sort: string | undefined, sortable = meta.sortable): Record<string, unknown>[] {
    if (!sort) return [{ [meta.dateField ?? 'createdAt']: 'desc' }, { id: 'asc' }];
    const [field, rawDir] = sort.split(':');
    const dir = rawDir === 'asc' ? 'asc' : 'desc';
    if (!sortable.includes(field)) throw new BadRequestException({ message: `can't sort by ${field}`, statusCode: 400 });
    const rel = meta.relations[field];
    if (rel) return [{ [field]: { [rel.target === 'User' ? 'firstName' : (rel.label[0] ?? 'id')]: dir } }, { id: 'asc' }];
    return [{ [field]: dir }, { id: 'asc' }];
  }

  private page(q: Query) {
    // a calendar, a chart or a board column over a bounded window may read up to 500 rows; anything else pages at 100
    const from = q.from ? new Date(q.from).getTime() : NaN;
    const to = q.to ? new Date(q.to).getTime() : NaN;
    const bounded = Number.isFinite(from) && Number.isFinite(to) && to >= from && to - from <= 400 * 86_400_000;
    const limit = Math.min(Math.max(Number(q.limit) || 20, 1), bounded ? 500 : 100);
    const page = Math.max(Number(q.page) || 1, 1);
    return { limit, page, skip: (page - 1) * limit };
  }

  async list(meta: EntityMeta, actor: Actor, q: Query): Promise<Paginated<unknown>> {
    this.allow(meta, 'list', actor);
    const where = await this.listWhere(meta, actor, q);
    const { limit, page, skip } = this.page(q);
    const [rows, total] = await this.prisma.$transaction([
      this.db(this.prisma, meta).findMany({ where, include: this.relationInclude(meta), orderBy: this.orderBy(meta, q.sort), skip, take: limit }),
      this.db(this.prisma, meta).count({ where }),
    ]);
    return { data: (rows as unknown[]).map((r) => this.decorate(meta, r)), total: total as number, page, limit };
  }

  async summary(meta: EntityMeta, actor: Actor, q: Query) {
    this.allow(meta, 'list', actor);
    const where = await this.listWhere(meta, actor, q);
    const db = this.db(this.prisma, meta);
    const total: number = await db.count({ where });
    const by: Record<string, Record<string, number>> = {};
    const groups = [...(meta.workflow ? ['state'] : []), ...meta.facets.enums, ...meta.facets.booleans];
    for (const g of groups) {
      const rows: any[] = await db.groupBy({ by: [g], where, _count: { _all: true } });
      by[g] = {};
      for (const r of rows) by[g][String(r[g])] = r._count._all;
    }
    const sum: Record<string, number> = {};
    const avg: Record<string, number> = {};
    if (meta.numeric.length) {
      const agg = await db.aggregate({
        where,
        _sum: Object.fromEntries(meta.numeric.map((f) => [f, true])),
        _avg: Object.fromEntries(meta.numeric.map((f) => [f, true])),
      });
      for (const f of meta.numeric) {
        sum[f] = Number(agg._sum?.[f] ?? 0);
        avg[f] = Number(agg._avg?.[f] ?? 0);
      }
    }
    // ?compare=1 with a period: the same figures for the window just before it (KPI change pills).
    let previous: { total: number; sum: Record<string, number> } | undefined;
    if (q.compare === '1' && q.period && q.period !== 'all') {
      const start = this.periodStart(q.period);
      // Same elapsed length as the current window, ending where it starts.
      const span = Math.max(3_600_000, this.rt.now().getTime() - start.getTime());
      const prevWhere = await this.listWhere(meta, actor, { ...q, period: undefined, from: new Date(start.getTime() - span).toISOString(), to: new Date(start.getTime() - 1).toISOString() });
      const prevAgg = meta.numeric.length ? await db.aggregate({ where: prevWhere, _sum: Object.fromEntries(meta.numeric.map((f) => [f, true])) }) : undefined;
      previous = {
        total: await db.count({ where: prevWhere }),
        sum: Object.fromEntries(meta.numeric.map((f) => [f, Number(prevAgg?._sum?.[f] ?? 0)])),
      };
    }
    return { total, by, sum, avg, ...(previous ? { previous } : {}) };
  }

  // ── read one ──────────────────────────────────────────────────────────────

  async detail(meta: EntityMeta, actor: Actor, id: string) {
    this.allow(meta, 'detail', actor);
    const sw = await this.scope.where(this.prisma as unknown as Tx, meta, actor);
    const row = await this.db(this.prisma, meta).findFirst({
      where: { AND: [{ id }, sw] },
      include: { ...this.relationInclude(meta), ...meta.detailInclude },
    });
    if (!row) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
    return this.decorateDetail(meta, row);
  }

  // ── writes ────────────────────────────────────────────────────────────────

  private ctx(tx: Tx, actor: Actor, row: unknown): StepCtx {
    return { tx, rt: this.rt, actor, row, input: {}, note: null, depth: 0, cause: 'crud' };
  }

  async create(meta: EntityMeta, actor: Actor, body: unknown) {
    this.allow(meta, 'create', actor);
    if (!meta.createSchema) throw new NotFoundException();
    // A scoped role never names the owner: it is always the caller's own principal,
    // stamped inside the transaction below — so it isn't required from the client.
    const scoped = this.scope.isScoped(meta, actor) ? meta.scopes[actor.role] : undefined;
    const input: Record<string, unknown> = { ...((body ?? {}) as Record<string, unknown>) };
    // files a create form staged before the record existed (the `attachments` element in a form)
    const stage = typeof input._stage === 'string' && input._stage ? input._stage : undefined;
    delete input._stage;
    if (scoped && scoped.fk !== 'id' && !scoped.through) input[scoped.fk] = 'owner';
    const parsed = meta.createSchema.safeParse(input);
    if (!parsed.success) throw new BadRequestException({ message: zodMessage(parsed.error), statusCode: 400 });
    const data: Record<string, unknown> = { ...(parsed.data as Record<string, unknown>) };
    for (const s of meta.system) delete data[s];
    return withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const owner = await this.scope.ownerFor(tx, meta, actor);
        if (owner) data[owner.fk] = owner.id;
        await this.scope.assertOwnParent(tx, meta, data, actor);
        if (meta.numbering) data[meta.numbering.field] = await this.rt.number(tx, meta.name);
        if (meta.audit) {
          data.createdById = actor.system ? null : actor.id;
          data.updatedById = actor.system ? null : actor.id;
        }
        data.createdAt = this.rt.now();
        // a new card goes to the end of the hand-kept order
        if (meta.rank && data[meta.rank] == null) data[meta.rank] = await this.lastRank(tx, meta);
        const row = await this.db(tx, meta).create({ data });
        await this.rt.created(tx, actor, meta.name, row.id);
        this.rt.touched(meta.name);
        const c = this.ctx(tx, actor, row);
        // a hook can fill in what the row is judged on (an end time from a duration): the invariants read the finished row
        await meta.hooks?.afterWrite?.(c);
        await meta.invariants?.create?.(c);
        if (stage && meta.attachments) await this.files.claim(tx, actor, stage, meta.name, row.id);
        const fresh = await this.db(tx, meta).findUnique({ where: { id: row.id }, include: this.relationInclude(meta) });
        return this.decorate(meta, fresh);
      }, TX_OPTS),
    );
  }

  async update(meta: EntityMeta, actor: Actor, id: string, body: unknown) {
    this.allow(meta, 'update', actor);
    if (!meta.updateSchema) throw new NotFoundException();
    const parsed = meta.updateSchema.safeParse(body ?? {});
    if (!parsed.success) throw new BadRequestException({ message: zodMessage(parsed.error), statusCode: 400 });
    const data: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(parsed.data as Record<string, unknown>)) if (v !== undefined) data[k] = v;
    for (const s of meta.system) delete data[s];
    const scoped = this.scope.isScoped(meta, actor) ? meta.scopes[actor.role] : undefined;
    if (scoped) delete data[scoped.fk];
    return withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const existing = await this.db(tx, meta).findUnique({ where: { id } });
        if (!existing) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
        await this.scope.assertCanSee(tx, meta, existing, actor);
        if (meta.audit) data.updatedById = actor.system ? null : actor.id;
        const row = await this.db(tx, meta).update({ where: { id }, data });
        this.rt.touched(meta.name);
        const c = this.ctx(tx, actor, row);
        await meta.hooks?.afterWrite?.(c);
        await meta.invariants?.update?.(c);
        const fresh = await this.db(tx, meta).findUnique({ where: { id }, include: this.relationInclude(meta) });
        return this.decorate(meta, fresh);
      }, TX_OPTS),
    );
  }

  async remove(meta: EntityMeta, actor: Actor, id: string): Promise<void> {
    this.allow(meta, 'delete', actor);
    await withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const existing = await this.db(tx, meta).findUnique({ where: { id } });
        if (!existing) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
        await this.scope.assertCanSee(tx, meta, existing, actor);
        const c = this.ctx(tx, actor, existing);
        await meta.invariants?.delete?.(c);
        await this.db(tx, meta).delete({ where: { id } });
        if (meta.attachments) await this.files.dropFor(tx, { entity: meta.name, recordId: id });
        this.rt.touched(meta.name);
        await meta.hooks?.afterDelete?.(c);
      }, TX_OPTS),
    );
  }

  // ── hand-kept order (a board) ─────────────────────────────────────────────

  private async lastRank(tx: Tx, meta: EntityMeta): Promise<string> {
    const last = await this.db(tx, meta).findFirst({ where: { [meta.rank!]: { not: null } }, orderBy: [{ [meta.rank!]: 'desc' }], select: { [meta.rank!]: true } });
    return between((last?.[meta.rank!] as string | undefined) ?? null, null);
  }

  /** Every row of the entity gets a fresh, evenly spread key in its current order (at most a few thousand rows). */
  private async respread(tx: Tx, meta: EntityMeta): Promise<void> {
    const rank = meta.rank!;
    const rows: { id: string }[] = await this.db(tx, meta).findMany({ select: { id: true }, orderBy: [{ [rank]: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }], take: 5000 });
    const keys = spread(rows.length);
    for (const [i, r] of rows.entries()) await this.db(tx, meta).update({ where: { id: r.id }, data: { [rank]: keys[i] } });
  }

  /**
   * A card dropped on a board: the transition it asks for (checked as if pressed), a field it sets (a column that is an enum),
   * and its place between the cards above (`after`) and below (`before`), in one transaction. A refusal moves nothing.
   */
  async move(meta: EntityMeta, actor: Actor, id: string, body: unknown) {
    const rank = meta.rank;
    if (!rank) throw new NotFoundException();
    const b = (body ?? {}) as { after?: unknown; before?: unknown; transition?: unknown; set?: unknown };
    const idOrNull = (v: unknown, name: string): string | null => {
      if (v === undefined || v === null || v === '') return null;
      if (typeof v !== 'string') throw new BadRequestException({ message: `${name} must be a record id`, statusCode: 400 });
      return v;
    };
    const after = idOrNull(b.after, 'after');
    const before = idOrNull(b.before, 'before');
    const t = b.transition as { action?: unknown; note?: unknown; input?: unknown; fields?: unknown } | undefined;
    if (t !== undefined && (typeof t !== 'object' || typeof t?.action !== 'string')) throw new BadRequestException({ message: 'transition needs an action', statusCode: 400 });
    let set: Record<string, unknown> | undefined;
    if (b.set !== undefined) {
      if (!meta.access.update.includes(actor.role) || !meta.updateSchema) throw new ForbiddenException({ message: 'You are not allowed to do that', statusCode: 403 });
      const parsed = (meta.updateSchema as unknown as { partial: () => { safeParse: (x: unknown) => { success: boolean; data?: unknown; error?: unknown } } }).partial().safeParse(b.set);
      if (!parsed.success) throw new BadRequestException({ message: zodMessage(parsed.error), statusCode: 400 });
      set = Object.fromEntries(Object.entries(parsed.data as Record<string, unknown>).filter(([k, v]) => v !== undefined && !meta.system.includes(k)));
    }
    // reordering alone is for whoever may change the record or move it along its flow
    const movers = new Set([...meta.access.update, ...(this.registry.workflowFor(meta.name)?.transitions.filter((x) => x.http).flatMap((x) => x.roles) ?? [])]);
    if (!movers.has(actor.role)) throw new ForbiddenException({ message: 'You are not allowed to do that', statusCode: 403 });
    return withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const db = this.db(tx, meta);
        const existing = await db.findUnique({ where: { id } });
        if (!existing) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
        await this.scope.assertCanSee(tx, meta, existing, actor);
        if (t) await this.workflows.httpInTx(tx, meta.name, id, t.action as string, actor, { note: t.note, input: t.input, fields: t.fields });
        if (set && Object.keys(set).length) {
          if (meta.audit) set.updatedById = actor.system ? null : actor.id;
          await db.update({ where: { id }, data: set });
        }
        const keyOf = async (other: string | null): Promise<string | null | undefined> => {
          if (!other) return null;
          const r = await db.findUnique({ where: { id: other }, select: { id: true, [rank]: true } });
          if (!r) throw new BadRequestException({ message: `${other} is not a ${meta.name}`, statusCode: 400 });
          return r[rank] as string | null | undefined;
        };
        let lo = await keyOf(after);
        let hi = await keyOf(before);
        // an unranked neighbour, keys out of order (two moves crossed) or keys grown long: spread them all again first
        if ((after && !lo) || (before && !hi) || (lo && hi && lo >= hi) || (lo?.length ?? 0) > RANK_MAX || (hi?.length ?? 0) > RANK_MAX) {
          await this.respread(tx, meta);
          lo = await keyOf(after);
          hi = await keyOf(before);
          if (lo && hi && lo >= hi) throw new BadRequestException({ message: `"after" must come before "before"`, statusCode: 400 });
        }
        if (after || before) await db.update({ where: { id }, data: { [rank]: between(lo, hi) } });
        else if (!existing[rank]) await db.update({ where: { id }, data: { [rank]: await this.lastRank(tx, meta) } });
        this.rt.touched(meta.name);
        const fresh = await db.findUnique({ where: { id }, include: this.relationInclude(meta) });
        return this.decorate(meta, fresh);
      }, TX_OPTS),
    );
  }

  // ── relation pickers ──────────────────────────────────────────────────────

  async options(meta: EntityMeta, actor: Actor, q: Query): Promise<{ value: string; label: string }[]> {
    this.allow(meta, 'options', actor);
    const and: Record<string, unknown>[] = [];
    const sw = await this.scope.where(this.prisma as unknown as Tx, meta, actor);
    if (Object.keys(sw).length) and.push(sw);
    const ids = csv(q.ids);
    if (ids.length) and.push({ id: { in: ids } });
    else if (q.q?.trim()) {
      const text = q.q.trim();
      and.push({ OR: meta.label.filter((f) => f !== 'id').map((f) => ({ [f]: { contains: text } })) });
    }
    const rows: any[] = await this.db(this.prisma, meta).findMany({
      where: and.length ? { AND: and } : {},
      select: { id: true, ...Object.fromEntries(meta.label.map((f) => [f, true])) },
      orderBy: [{ [meta.label[0] ?? 'id']: 'asc' }],
      take: ids.length ? ids.length : 50,
    });
    return rows.map((r) => ({ value: r.id, label: this.labelOf(meta.name, r) }));
  }

  // ── public (anonymous) reads ──────────────────────────────────────────────

  async publicList(meta: EntityMeta, q: Query) {
    const pub = meta.public;
    if (!pub) throw new NotFoundException();
    const and: Record<string, unknown>[] = [pub.where];
    const text = q.q?.trim();
    if (text && pub.search.length) and.push({ OR: pub.search.map((f) => ({ [f]: { contains: text } })) });
    for (const f of pub.filters.enums) {
      const vals = csv(q[f]);
      if (vals.length) and.push({ [f]: { in: vals } });
    }
    for (const f of pub.filters.booleans) if (q[f] === 'true' || q[f] === 'false') and.push({ [f]: q[f] === 'true' });
    for (const fk of pub.filters.fks) {
      const vals = csv(q[fk]);
      if (vals.length === 1) and.push({ [fk]: vals[0] });
      else if (vals.length > 1) and.push({ [fk]: { in: vals } });
    }
    and.push(...this.declaredFilters(meta, q, true));
    // a stay resource (a home, a room): free on the asked nights, the right stay length and party size
    if (this.registry.stay?.resource.entity === meta.name) and.push(...(this.rt.stay?.searchWhere(q) ?? []));
    if (q.exclude) and.push({ id: { not: q.exclude } });
    const ids = csv(q.ids);
    if (ids.length) and.push({ id: { in: ids } });
    // from / to on the entity's date field, when visitors may see that field (e.g. a public timetable)
    const range = this.dateRange(q);
    if (Object.keys(range).length && meta.dateField && pub.select[meta.dateField]) and.push({ [meta.dateField]: range });
    const { limit, page, skip } = this.page(q);
    const where = { AND: and };
    let orderBy: Record<string, unknown>[] = [{ createdAt: 'desc' }, { id: 'asc' }];
    if (q.sort) {
      const [field, rawDir] = q.sort.split(':');
      if (!pub.sortable.includes(field)) throw new BadRequestException({ message: `can't sort by ${field}`, statusCode: 400 });
      orderBy = [{ [field]: rawDir === 'asc' ? 'asc' : 'desc' }, { id: 'asc' }];
    }
    const [rows, total] = await this.prisma.$transaction([
      this.db(this.prisma, meta).findMany({ where, select: pub.select, orderBy, skip, take: limit }),
      this.db(this.prisma, meta).count({ where }),
    ]);
    return { data: rows, total: total as number, page, limit };
  }

  async publicDetail(meta: EntityMeta, key: string) {
    const pub = meta.public;
    if (!pub) throw new NotFoundException();
    const or: Record<string, unknown>[] = [{ id: key }];
    if (pub.key) or.push({ [pub.key]: key });
    const row = await this.db(this.prisma, meta).findFirst({
      where: { AND: [pub.where, { OR: or }] },
      select: { ...pub.select, ...pub.include },
    });
    if (!row) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
    return row;
  }
}
