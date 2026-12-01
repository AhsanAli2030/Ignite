import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AttachmentService } from './attachments';
import { postgres } from './dialect';
import { badInput } from './errors';
import { RANK_MAX, between, spread } from './rank';
import { AppRegistry } from './registry';
import { Runtime } from './runtime';
import { ScopeService } from './scope';
import { TX_OPTS, withTxRetry } from './tx';
import type { Actor, EntityMeta, Paginated, Tx } from './types';
import type { WriteCtx } from './write';
import { WorkflowEngine } from './workflow';

type Query = Record<string, string | undefined>;

/** A record id made before its insert (a parent whose children are written with it): cuid-shaped, unique enough. */
const newId = () => `c${Date.now().toString(36)}${randomBytes(8).toString('hex')}`;
type Op = 'list' | 'detail' | 'create' | 'update' | 'delete' | 'options';



/** Up to this many rows near a point are found, nearest first (`?near=`). */
const NEAR_MAX = 2000;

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
    if (!meta.access[op].includes(actor.role) || actor.deny?.includes(`${meta.name}:${op}`)) throw new ForbiddenException({ message: 'You are not allowed to do that', statusCode: 403 });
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
      : d.toLocaleString(this.registry.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: this.registry.timezone });
  }

  relationInclude(meta: EntityMeta): Record<string, unknown> {
    const inc: Record<string, unknown> = {};
    for (const [name, rel] of Object.entries(meta.relations)) inc[name] = { select: { id: true, ...rel.select } };
    // D11: a many-to-many list comes with each row's name (at most 100)
    for (const [name, m] of Object.entries(meta.many ?? {})) inc[name] = { select: { id: true, ...m.select }, take: 100, orderBy: { id: 'asc' } };
    return inc;
  }

  decorate(meta: EntityMeta, row: any): any {
    if (!row) return row;
    const out: any = this.rt.values.out(meta, { ...row });
    out._label = this.labelOf(meta.name, row);
    for (const [name, rel] of Object.entries(meta.relations)) {
      if (out[name] && typeof out[name] === 'object') out[name] = { ...out[name], _label: this.labelOf(rel.target, out[name]) };
    }
    for (const [name, m] of Object.entries(meta.many ?? {})) {
      if (Array.isArray(out[name])) out[name] = out[name].map((x: any) => ({ ...x, _label: this.labelOf(m.target, x) }));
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
    // A4: a field the actor may not see can't be searched, filtered or faceted by (the order and counts would tell)
    const hidden = new Set(actor ? this.scope.hiddenFor(meta, actor) : []);
    for (const k of Object.keys(q)) {
      const declared = meta.filters?.[k];
      if (q[k] !== undefined && q[k] !== '' && (hidden.has(k) || (declared && hidden.has(declared.field)))) throw new BadRequestException({ message: `can't filter by ${k}`, statusCode: 400 });
    }
    const text = q.q?.trim().slice(0, 200);
    if (text && (meta.search.length || meta.fulltext?.length)) {
      const or: Record<string, unknown>[] = [];
      for (const f of meta.search.filter((x) => !hidden.has(x))) {
        const rel = meta.relations[f];
        if (rel) {
          const fields = rel.target === 'User' ? [...USER_LABEL, 'email'] : rel.label;
          for (const lf of fields) or.push({ [f]: { [lf]: { contains: text } } });
        } else or.push({ [f]: { contains: text } });
      }
      // D16/P10: the words, matched by the full-text index (each a prefix: "isoton" finds "isotonic"); the
      // operators people type are taken out, and a word too short for the index still matches through "contains"
      if (meta.fulltext?.length) {
        const words = text.replace(/[+\-<>()~*"@]+/g, ' ').split(/\s+/).filter((w) => w.length >= 3).slice(0, 12);
        if (words.length) {
          // Postgres (a file database) has no MySQL full-text index: every word must appear, without case (PrismaService)
          if (postgres()) or.push({ AND: words.map((w) => ({ searchText: { contains: w } })) });
          else or.push({ searchText: { search: words.map((w) => `+${w}*`).join(' ') } });
        }
      }
      and.push(or.length ? { OR: or } : { id: { in: [] } });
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
    // one id, or a comma list (the links of the tasks a chart shows); `none`: the rows with no link (a tree's roots)
    for (const fk of meta.facets.fks) {
      const ids = csv(q[fk]);
      if (ids.length > 200) throw new BadRequestException({ message: `at most 200 ${fk} values`, statusCode: 400 });
      if (ids.length === 1 && ids[0] === 'none') and.push({ [fk]: null });
      else if (ids.length === 1) and.push({ [fk]: ids[0] });
      else if (ids.length > 1) and.push({ [fk]: { in: ids } });
    }
    // D3: a list field holding any of these values (`?labels=urgent,blocked`)
    for (const f of meta.facets.lists ?? []) {
      const vals = csv(q[f]);
      if (!vals.length) continue;
      const fm = meta.fields[f];
      if (fm?.of === 'enum') {
        const bad = vals.filter((v) => !(fm.values ?? []).includes(v));
        if (bad.length) throw new BadRequestException({ message: `unknown ${f}: ${bad.join(', ')}`, statusCode: 400 });
      }
      const typed = fm?.of === 'int' ? vals.map(Number) : vals;
      and.push({ OR: typed.map((v) => ({ [f]: { array_contains: [v] } })) });
    }
    // D11: linked to any of these rows (`?tags=<id>,<id>`)
    for (const f of Object.keys(meta.many ?? {})) {
      const ids = csv(q[f]);
      if (ids.length > 200) throw new BadRequestException({ message: `at most 200 ${f} values`, statusCode: 400 });
      if (ids.length) and.push({ [f]: { some: { id: { in: ids } } } });
    }
    // D12: a subtree (`?under=<id>`: everything below that row; `&self=1` with it)
    if (meta.tree && q.under) {
      const top = await this.db(tx, meta).findUnique({ where: { id: q.under }, select: { id: true, treePath: true } });
      if (!top) and.push({ id: { in: [] } });
      else and.push(q.self === '1' ? { treePath: { startsWith: top.treePath ?? `/${top.id}/` } } : { AND: [{ treePath: { startsWith: top.treePath ?? `/${top.id}/` } }, { id: { not: top.id } }] });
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
    if (q.period && q.period !== 'all') and.push({ [dateField]: this.periodRange(q.period) });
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
        if (f.type === 'decimal') {
          if (!/^-?\d+(\.\d+)?$/.test(v)) throw new BadRequestException({ message: `${param} must be a number`, statusCode: 400 });
          return v;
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

  /** Start of `today` / `7d` / `30d` / … (see periodRange). */
  private periodStart(period: string): Date {
    return this.periodRange(period).gte;
  }

  /**
   * S7: a period as a date range on the platform clock, in the app's time zone: rolling windows (`7d`, `30d`, `90d`,
   * `12m`) and calendar ones (`today`, `yesterday`, `week`, `month`, `quarter`, `year` — this one so far — and
   * `lastWeek`, `lastMonth`, `lastQuarter`, `lastYear`; `ytd` is `year`).
   */
  periodRange(period: string): { gte: Date; lt?: Date } {
    const now = this.rt.now();
    const tz = this.registry.timezone;
    // the wall-clock date parts in the app's zone, and the instant a local midnight is
    const parts = (d: Date) => {
      const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short' }).formatToParts(d).map((x) => [x.type, x.value]));
      return { y: Number(p.year), m: Number(p.month), d: Number(p.day), wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) };
    };
    const midnight = (y: number, m: number, d: number): Date => {
      // the UTC instant of local midnight on y-m-d (Date.UTC rolls a day 0 or 32 into the next month); a DST change
      // that day moves the offset, so it is read again at the answer
      const guess = Date.UTC(y, m - 1, d);
      const first = this.zoneMinutes(new Date(guess), tz);
      let t = guess - first * 60_000;
      const second = this.zoneMinutes(new Date(t), tz);
      if (second !== first) t = guess - second * 60_000;
      return new Date(t);
    };
    const { y, m, d, wd } = parts(now);
    const days = (n: number) => ({ gte: new Date(midnight(y, m, d).getTime() - n * 86_400_000) });
    const rolling: Record<string, () => { gte: Date; lt?: Date }> = {
      today: () => ({ gte: midnight(y, m, d) }),
      yesterday: () => ({ gte: new Date(midnight(y, m, d).getTime() - 86_400_000), lt: midnight(y, m, d) }),
      '7d': () => days(7),
      '30d': () => days(30),
      '90d': () => days(90),
      '12m': () => ({ gte: midnight(y - 1, m, d) }),
      week: () => ({ gte: midnight(y, m, d - ((wd + 6) % 7)) }),
      lastWeek: () => ({ gte: midnight(y, m, d - ((wd + 6) % 7) - 7), lt: midnight(y, m, d - ((wd + 6) % 7)) }),
      month: () => ({ gte: midnight(y, m, 1) }),
      lastMonth: () => ({ gte: midnight(m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1, 1), lt: midnight(y, m, 1) }),
      quarter: () => ({ gte: midnight(y, Math.floor((m - 1) / 3) * 3 + 1, 1) }),
      lastQuarter: () => {
        const q0 = Math.floor((m - 1) / 3) * 3 + 1;
        return { gte: midnight(q0 === 1 ? y - 1 : y, q0 === 1 ? 10 : q0 - 3, 1), lt: midnight(y, q0, 1) };
      },
      year: () => ({ gte: midnight(y, 1, 1) }),
      ytd: () => ({ gte: midnight(y, 1, 1) }),
      lastYear: () => ({ gte: midnight(y - 1, 1, 1), lt: midnight(y, 1, 1) }),
    };
    const make = rolling[period];
    if (!make) throw new BadRequestException({ message: `period must be one of ${Object.keys(rolling).join('|')}|all`, statusCode: 400 });
    return make();
  }

  /** Minutes the app's zone is ahead of UTC at `at`. */
  private zoneMinutes(at: Date, tz: string): number {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(at).map((x) => [x.type, x.value]));
    const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
    return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
  }

  /** P15: one field (`sort=dueAt:asc`) or several, in order (`sort=state:asc,dueAt:desc`); ties go by id. */
  private orderBy(meta: EntityMeta, sort: string | undefined, sortable = meta.sortable, hidden: readonly string[] = []): Record<string, unknown>[] {
    if (!sort) return [{ [meta.dateField ?? 'createdAt']: 'desc' }, { id: 'asc' }];
    const out: Record<string, unknown>[] = [];
    for (const part of sort.split(',').slice(0, 4)) {
      const [field, rawDir] = part.trim().split(':');
      const dir = rawDir === 'asc' ? 'asc' : 'desc';
      if (field === 'distance') continue;
      if (!sortable.includes(field) || hidden.includes(field)) throw new BadRequestException({ message: `can't sort by ${field}`, statusCode: 400 });
      const rel = meta.relations[field];
      // an empty value sorts last either way: "soonest due first" never opens on a project with no date (QA 2026-11-28)
      const empty = !rel && !!meta.fields[field]?.optional;
      out.push(rel ? { [field]: { [rel.target === 'User' ? 'firstName' : (rel.label[0] ?? 'id')]: dir } } : empty ? { [field]: { sort: dir, nulls: 'last' } } : { [field]: dir });
    }
    out.push({ id: 'asc' });
    return out;
  }

  private page(q: Query) {
    // a calendar, a chart or a board column over a bounded window may read up to 500 rows; anything else pages at 200
    const from = q.from ? new Date(q.from).getTime() : NaN;
    const to = q.to ? new Date(q.to).getTime() : NaN;
    const bounded = Number.isFinite(from) && Number.isFinite(to) && to >= from && to - from <= 400 * 86_400_000;
    const limit = Math.min(Math.max(Number(q.limit) || 20, 1), bounded ? 500 : 200);
    const page = Math.max(Number(q.page) || 1, 1);
    return { limit, page, skip: (page - 1) * limit };
  }

  /**
   * D9: `?near=<lat>,<lng>` (and `within=<metres>`, 25 km by default): the rows whose point is that close, nearest
   * first, with how far each is. Undefined when the query doesn't ask.
   */
  private async near(meta: EntityMeta, q: Query): Promise<Map<string, number> | undefined> {
    if (!q.near) return undefined;
    const geo = q.nearBy ?? Object.entries(meta.fields).find(([, f]) => f.type === 'geo')?.[0];
    if (!geo || meta.fields[geo]?.type !== 'geo') throw new BadRequestException({ message: `${meta.name} has no point to measure from`, statusCode: 400 });
    const [lat, lng] = q.near.split(',').map(Number);
    const within = Math.min(Math.max(Number(q.within) || 25_000, 1), 20_000_000);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new BadRequestException({ message: 'near is <latitude>,<longitude>', statusCode: 400 });
    const dLat = within / 111_320;
    const dLng = within / (111_320 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
    if (postgres()) {
      // great-circle distance on the same sphere as MySQL's ST_Distance_Sphere (radius 6370986 m)
      const la = `"${geo}Lat"`;
      const lo = `"${geo}Lng"`;
      const d = `2 * 6370986 * asin(sqrt(power(sin(radians(${la} - $1::float8) / 2), 2) + cos(radians($1::float8)) * cos(radians(${la})) * power(sin(radians(${lo} - $2::float8) / 2), 2)))`;
      const rows = (await this.prisma.$queryRawUnsafe(
        `SELECT id, d FROM (SELECT id, ${d} AS d FROM "${meta.table ?? meta.name}" WHERE ${la} BETWEEN $3::float8 AND $4::float8 AND ${lo} BETWEEN $5::float8 AND $6::float8) near WHERE d <= $7::float8 ORDER BY d LIMIT ${NEAR_MAX}`,
        lat,
        lng,
        lat - dLat,
        lat + dLat,
        lng - dLng,
        lng + dLng,
        within,
      )) as { id: string; d: number }[];
      return new Map(rows.map((r) => [r.id, Math.round(Number(r.d))]));
    }
    const la = `\`${geo}Lat\``;
    const lo = `\`${geo}Lng\``;
    const rows = (await this.prisma.$queryRawUnsafe(
      `SELECT id, ST_Distance_Sphere(POINT(${lo}, ${la}), POINT(?, ?)) AS d FROM \`${meta.table ?? meta.name}\` WHERE ${la} BETWEEN ? AND ? AND ${lo} BETWEEN ? AND ? HAVING d <= ? ORDER BY d LIMIT ${NEAR_MAX}`,
      lng,
      lat,
      lat - dLat,
      lat + dLat,
      lng - dLng,
      lng + dLng,
      within,
    )) as { id: string; d: number }[];
    return new Map(rows.map((r) => [r.id, Math.round(Number(r.d))]));
  }

  async list(meta: EntityMeta, actor: Actor, q: Query): Promise<Paginated<unknown> & { nextCursor?: string | null }> {
    this.allow(meta, 'list', actor);
    let where: Record<string, unknown> = await this.listWhere(meta, actor, q);
    const { limit, page, skip } = this.page(q);
    const near = await this.near(meta, q);
    if (near) where = { AND: [where, { id: { in: [...near.keys()] } }] };
    const hidden = this.scope.hiddenFor(meta, actor);
    const shape = (rows: unknown[]) => (rows as any[]).map((r) => {
      const out = this.scope.strip(meta, actor, this.decorate(meta, r)) as Record<string, unknown>;
      if (near) out._distance = near.get(String(r.id)) ?? null;
      return out;
    });
    // nearest first: the matching ids in distance order, then the page's rows
    if (near && (!q.sort || q.sort.startsWith('distance'))) {
      const ids: string[] = (await this.db(this.prisma, meta).findMany({ where, select: { id: true } })).map((r: { id: string }) => r.id);
      ids.sort((a, b) => (near.get(a) ?? 0) - (near.get(b) ?? 0));
      const pageIds = ids.slice(skip, skip + limit);
      const rows: any[] = await this.db(this.prisma, meta).findMany({ where: { id: { in: pageIds } }, include: this.relationInclude(meta) });
      rows.sort((a, b) => pageIds.indexOf(a.id) - pageIds.indexOf(b.id));
      return { data: shape(rows), total: ids.length, page, limit };
    }
    const orderBy = this.orderBy(meta, q.sort, meta.sortable, hidden);
    // P15: `cursor=<id>` reads the rows after that one in the same order (a feed that keeps growing doesn't repeat)
    const cursor = q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : { skip };
    // two plain reads, not a transaction: a list doesn't need a snapshot, and a transaction per page held a pooled connection (S16)
    const [rows, total] = await Promise.all([
      this.db(this.prisma, meta).findMany({ where, include: this.relationInclude(meta), orderBy, ...cursor, take: limit }),
      this.db(this.prisma, meta).count({ where }),
    ]);
    // A4: what the actor may not see never leaves the server
    const data = shape(rows as unknown[]);
    return { data, total: total as number, page, limit, nextCursor: (rows as unknown[]).length === limit ? String((rows as { id: string }[])[limit - 1].id) : null };
  }

  async summary(meta: EntityMeta, actor: Actor, q: Query) {
    this.allow(meta, 'list', actor);
    const where = await this.listWhere(meta, actor, q);
    const db = this.db(this.prisma, meta);
    const total: number = await db.count({ where });
    const by: Record<string, Record<string, number>> = {};
    const hiddenHere = new Set(this.scope.hiddenFor(meta, actor));
    const groups = [...(meta.workflow ? ['state'] : []), ...meta.facets.enums, ...meta.facets.booleans].filter((g) => !hiddenHere.has(g));
    const numeric = meta.numeric.filter((f) => !hiddenHere.has(f));
    for (const g of groups) {
      const rows: any[] = await db.groupBy({ by: [g], where, _count: { _all: true } });
      by[g] = {};
      for (const r of rows) by[g][String(r[g])] = r._count._all;
    }
    const sum: Record<string, number> = {};
    const avg: Record<string, number> = {};
    if (numeric.length) {
      const agg = await db.aggregate({
        where,
        _sum: Object.fromEntries(numeric.map((f) => [f, true])),
        _avg: Object.fromEntries(numeric.map((f) => [f, true])),
      });
      for (const f of numeric) {
        sum[f] = Number(agg._sum?.[f] ?? 0);
        avg[f] = Number(agg._avg?.[f] ?? 0);
      }
    }
    // ?compare=1 with a period: the same figures for the window just before it (KPI change pills).
    let previous: { total: number; sum: Record<string, number> } | undefined;
    if (q.compare === '1' && q.period && q.period !== 'all') {
      const range = this.periodRange(q.period);
      const start = range.gte;
      // Same elapsed length as the current window, ending where it starts.
      const span = Math.max(3_600_000, (range.lt ?? this.rt.now()).getTime() - start.getTime());
      const prevWhere = await this.listWhere(meta, actor, { ...q, period: undefined, from: new Date(start.getTime() - span).toISOString(), to: new Date(start.getTime() - 1).toISOString() });
      const prevAgg = numeric.length ? await db.aggregate({ where: prevWhere, _sum: Object.fromEntries(numeric.map((f) => [f, true])) }) : undefined;
      previous = {
        total: await db.count({ where: prevWhere }),
        sum: Object.fromEntries(numeric.map((f) => [f, Number(prevAgg?._sum?.[f] ?? 0)])),
      };
    }
    return { total, by, sum, avg, ...(previous ? { previous } : {}) };
  }

  /**
   * P11: totals grouped by a field, a relation or a stretch of time, over every row the caller may read (S8: never a
   * page of rows totalled in the browser). `by` is a field (`state`, `category`, `priority`) or a date field and a
   * unit (`createdAt:month`); `measures` is a list of `count`, `sum:<field>`, `avg:<field>`, `min:<field>`,
   * `max:<field>`, `distinct:<field>`, `median:<field>`, `p90:<field>`. The other query params filter as a list does.
   *
   *   GET /orders/aggregate?by=createdAt:month&measures=count,sum:totalCents&period=year
   *   → { groups: [{ key: '2026-01-01', label: 'Jan 2026', count: 12, sum: { totalCents: 91200 } }, …], total: {…} }
   */
  async aggregate(meta: EntityMeta, actor: Actor, q: Query, extra?: Record<string, unknown>, roleChecked = false) {
    if (!roleChecked) this.allow(meta, 'list', actor);
    const base = await this.listWhere(meta, actor, q);
    const where = extra && Object.keys(extra).length ? { AND: [base, extra] } : base;
    const hidden = new Set(this.scope.hiddenFor(meta, actor));
    const db = this.db(this.prisma, meta);
    const typeOf = (f: string): string | undefined => (f === 'createdAt' || f === 'updatedAt' ? 'datetime' : f === 'state' && meta.workflow ? 'enum' : meta.fields[f]?.type);
    type Measure = { op: 'count' | 'sum' | 'avg' | 'min' | 'max' | 'distinct' | 'median' | 'p90'; field?: string };
    const measures: Measure[] = [];
    for (const raw of csv(q.measures ?? 'count').slice(0, 8)) {
      const [op, field] = raw.split(':') as [Measure['op'], string | undefined];
      if (!['count', 'sum', 'avg', 'min', 'max', 'distinct', 'median', 'p90'].includes(op)) throw new BadRequestException({ message: `unknown measure ${op}`, statusCode: 400 });
      if (op === 'count') {
        measures.push({ op });
        continue;
      }
      const t = field ? typeOf(field) : undefined;
      if (!field || !t || hidden.has(field)) throw new BadRequestException({ message: `can't measure ${field ?? '(no field)'}`, statusCode: 400 });
      const numeric = ['int', 'money', 'decimal'].includes(t);
      if (['sum', 'avg', 'median', 'p90'].includes(op) && !numeric) throw new BadRequestException({ message: `${op} needs a number field (${field} is ${t})`, statusCode: 400 });
      if ((op === 'min' || op === 'max') && !numeric && t !== 'date' && t !== 'datetime') throw new BadRequestException({ message: `${op} needs a number or a date (${field} is ${t})`, statusCode: 400 });
      measures.push({ op, field });
    }
    const by = q.by?.trim();
    const [byField, unit] = by ? by.split(':') : [undefined, undefined];
    if (byField && (hidden.has(byField) || !typeOf(byField))) throw new BadRequestException({ message: `can't group by ${byField}`, statusCode: 400 });
    const rel = byField ? Object.values(meta.relations).find((r) => r.fk === byField) ?? meta.relations[byField] : undefined;
    const col = rel ? rel.fk : byField;
    // Number of every kind of value (Prisma gives Decimals for decimal columns)
    const num = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v : Number(v));
    type Totals = { count: number; [m: string]: unknown };
    type Group = Totals & { key: string | number | boolean | null; label?: string };
    const fold = (rows: Record<string, unknown>[]): Totals => {
      const g: Totals = { count: rows.length };
      for (const m of measures) {
        if (m.op === 'count') continue;
        const vals = rows.map((r) => r[m.field!]).filter((v) => v !== null && v !== undefined);
        const nums = vals.map((v) => (v instanceof Date ? v.getTime() : Number(v))).sort((a, b) => a - b);
        let v: unknown = null;
        if (m.op === 'sum') v = nums.reduce((a, b) => a + b, 0);
        else if (m.op === 'avg') v = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
        else if (m.op === 'min' || m.op === 'max') {
          const x = nums.length ? (m.op === 'min' ? nums[0] : nums[nums.length - 1]) : null;
          v = x === null ? null : vals[0] instanceof Date ? new Date(x) : x;
        } else if (m.op === 'distinct') v = new Set(vals.map((x) => (x instanceof Date ? x.getTime() : String(x)))).size;
        else if (m.op === 'median' || m.op === 'p90') {
          const p = m.op === 'median' ? 0.5 : 0.9;
          v = nums.length ? nums[Math.min(nums.length - 1, Math.floor(p * (nums.length - 1) + 0.5))] : null;
        }
        ((g[m.op] ??= {}) as Record<string, unknown>)[m.field!] = v;
      }
      return g;
    };
    const needRows = !byField || !!unit || measures.some((m) => m.op === 'distinct' || m.op === 'median' || m.op === 'p90');
    const fields = [...new Set([...(col ? [col] : []), ...measures.filter((m) => m.field).map((m) => m.field!)])];
    let groups: Group[] = [];
    let total: Totals;
    if (needRows) {
      // a stretch of time, or measures a database GROUP BY can't give: the rows themselves (at most 50,000)
      const LIMIT = 50_000;
      const rows: Record<string, unknown>[] = await db.findMany({ where, select: { id: true, ...Object.fromEntries(fields.map((f) => [f, true])) }, take: LIMIT + 1 });
      if (rows.length > LIMIT) throw new BadRequestException({ message: `More than ${LIMIT} rows: narrow the period or the filters`, statusCode: 400 });
      total = fold(rows);
      if (byField) {
        if (unit && !['date', 'datetime'].includes(String(typeOf(byField)))) throw new BadRequestException({ message: `${byField} is not a date`, statusCode: 400 });
        if (unit && !['day', 'week', 'month', 'quarter', 'year', 'hour', 'weekday'].includes(unit)) throw new BadRequestException({ message: 'unit is day|week|month|quarter|year|hour|weekday', statusCode: 400 });
        const keyOf = (v: unknown): string | number | boolean | null => (v === null || v === undefined ? null : unit ? this.bucket(v as Date, unit, typeOf(byField) === 'date') : v instanceof Date ? v.toISOString() : (v as string | number | boolean));
        const buckets = new Map<string, { key: Group['key']; rows: Record<string, unknown>[] }>();
        for (const r of rows) {
          const k = keyOf(r[byField!]);
          const id = JSON.stringify(k);
          if (!buckets.has(id)) buckets.set(id, { key: k, rows: [] });
          buckets.get(id)!.rows.push(r);
        }
        groups = [...buckets.values()].map((b) => ({ key: b.key, ...fold(b.rows) }));
      }
    } else {
      const agg = (op: 'sum' | 'avg' | 'min' | 'max') => {
        const fs = measures.filter((m) => m.op === op).map((m) => m.field!);
        return fs.length ? { [`_${op}`]: Object.fromEntries(fs.map((f) => [f, true])) } : {};
      };
      const rows: any[] = await db.groupBy({ by: [col], where, _count: { _all: true }, ...agg('sum'), ...agg('avg'), ...agg('min'), ...agg('max'), orderBy: { _count: { [col!]: 'desc' } }, take: 200 });
      groups = rows.map((r) => {
        const g: Group = { key: r[col!] instanceof Date ? r[col!].toISOString() : r[col!], count: r._count._all };
        for (const m of measures) if (m.op !== 'count') ((g[m.op] ??= {}) as Record<string, unknown>)[m.field!] = num(r[`_${m.op}`]?.[m.field!]) ?? (m.op === 'sum' ? 0 : null);
        return g;
      });
      const t: any = await db.aggregate({ where, _count: { _all: true }, ...agg('sum'), ...agg('avg'), ...agg('min'), ...agg('max') });
      total = { count: t._count._all };
      for (const m of measures) if (m.op !== 'count') ((total[m.op] ??= {}) as Record<string, unknown>)[m.field!] = num(t[`_${m.op}`]?.[m.field!]) ?? (m.op === 'sum' ? 0 : null);
    }
    // names for a relation's ids; time buckets in order, the rest largest first
    if (rel) {
      const target = rel.target === 'User' ? undefined : this.registry.entities.get(rel.target);
      const ids = groups.map((g) => g.key).filter((k): k is string => typeof k === 'string');
      const named: any[] = ids.length ? await (this.prisma as any)[target ? target.delegate : 'user'].findMany({ where: { id: { in: ids } }, select: { id: true, ...rel.select } }) : [];
      const label = new Map(named.map((n) => [n.id, this.labelOf(rel.target, n)]));
      for (const g of groups) g.label = typeof g.key === 'string' ? (label.get(g.key) ?? g.key) : '';
    }
    if (unit) groups.sort((a, b) => String(a.key).localeCompare(String(b.key)));
    else groups.sort((a, b) => b.count - a.count);
    return { by: by ?? null, measures: measures.map((m) => (m.field ? `${m.op}:${m.field}` : m.op)), groups, total };
  }

  /**
   * P11: a named report (`backend.reports`): its grouping and measures are fixed, its condition added; the query may
   * narrow it further (a period, the list's filters). Rows are still only those the reader may see.
   */
  async report(name: string, actor: Actor, q: Query) {
    const r = this.registry.reports.get(name);
    if (!r) throw new NotFoundException({ message: `No report "${name}"`, statusCode: 404 });
    if (!r.roles.includes(actor.role)) throw new ForbiddenException({ message: 'You are not allowed to do that', statusCode: 403 });
    const meta = this.registry.entity(r.entity);
    const out = await this.aggregate(meta, actor, { ...q, by: r.by, measures: r.measures.join(','), period: q.period ?? r.period }, r.where ? this.rt.fx.resolve(r.where, actor.id) : undefined, true);
    return { name, label: r.label, ...out };
  }

  /** The start of the stretch of time a moment falls in, in the app's time zone: `2026-03-01` for March 2026. */
  private bucket(v: Date, unit: string, dateOnly: boolean): string | number {
    const d = new Date(v);
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: dateOnly ? 'UTC' : this.registry.timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', weekday: 'short' }).formatToParts(d).map((x) => [x.type, x.value]));
    const y = Number(p.year);
    const m = Number(p.month);
    const day = Number(p.day);
    const iso = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm - 1, dd)).toISOString().slice(0, 10);
    if (unit === 'hour') return Number(p.hour);
    if (unit === 'weekday') return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday) + 1;
    if (unit === 'day') return iso(y, m, day);
    if (unit === 'week') {
      const wd = (['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) + 6) % 7;
      return iso(y, m, day - wd);
    }
    if (unit === 'month') return iso(y, m, 1);
    if (unit === 'quarter') return iso(y, Math.floor((m - 1) / 3) * 3 + 1, 1);
    return iso(y, 1, 1);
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
    return this.scope.strip(meta, actor, this.decorateDetail(meta, row));
  }

  // ── writes ────────────────────────────────────────────────────────────────

  /** Who writes, for the write gateway: an HTTP caller of the CRUD endpoints. */
  private wctx(actor: Actor): WriteCtx {
    return { actor, depth: 0, cause: 'crud' };
  }

  async create(meta: EntityMeta, actor: Actor, body: unknown) {
    this.allow(meta, 'create', actor);
    if (!meta.createSchema) throw new NotFoundException();
    // A scoped role never names the owner: it is always the caller's own principal,
    // stamped inside the transaction below — so it isn't required from the client.
    const scoped = this.scope.isScoped(meta, actor) ? meta.scopes[actor.role] : undefined;
    const input: Record<string, unknown> = { ...((body ?? {}) as Record<string, unknown>) };
    // A4: a field the caller may not set
    this.scope.assertWritable(meta, actor, input);
    // files a create form staged before the record existed (the `attachments` element in a form)
    const stage = typeof input._stage === 'string' && input._stage ? input._stage : undefined;
    delete input._stage;
    const ownerKey = scoped && !scoped.through ? (scoped.paths?.length ? (scoped.paths[0].direct ? scoped.paths[0].fk : '') : scoped.fk) : '';
    if (ownerKey && ownerKey !== 'id') input[ownerKey] = 'owner';
    // L15: the child rows this save carries, each checked against its own fields
    const children = this.takeChildren(meta, input);
    const parsed = meta.createSchema.safeParse(input);
    if (!parsed.success) throw badInput(parsed.error);
    const sent: Record<string, unknown> = { ...(parsed.data as Record<string, unknown>) };
    for (const s of meta.system) delete sent[s];
    return withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        // a fresh copy per attempt: a retried transaction starts from what was sent
        const data: Record<string, unknown> = { ...sent };
        // L15: with children, the record's own rules wait for the whole (they run once, on the finished record)
        if (children.length) data.id = newId();
        const held = children.length ? { chain: new Set([`${meta.name}:${data.id}`]) } : {};
        const owner = await this.scope.ownerFor(tx, meta, actor);
        if (owner) data[owner.fk] = owner.id;
        // A3: a role's row filter is filled in (a customer's note is never internal)
        Object.assign(data, this.scope.rowStamp(meta, actor));
        await this.scope.assertOwnParent(tx, meta, data, actor);
        // S2: every id sent must name a row the caller could read
        await this.scope.assertRefs(tx, meta, data, actor);
        // the richer types into their columns (decimals, points, files, many-to-many, secrets) and the defaults the server works out
        const { files } = await this.rt.values.toData(tx, meta, data, 'create', actor);
        if (meta.numbering) data[meta.numbering.field] = await this.rt.number(tx, meta.name, data);
        // the parents whose counts this row changes, locked before the insert share-locks them
        await this.rt.values.lockParents(tx, meta, [data]);
        if (meta.audit) {
          data.createdById = actor.system ? null : actor.id;
          data.updatedById = actor.system ? null : actor.id;
        }
        data.createdAt = this.rt.now();
        // a new card goes to the end of the hand-kept order
        if (meta.rank && data[meta.rank] == null) data[meta.rank] = await this.lastRank(tx, meta);
        // the write gateway runs the creation event, the hooks and then the invariants on the finished row
        const row = await this.rt.write.create(tx, { ...this.wctx(actor), ...held }, meta.name, () => this.db(tx, meta).create({ data }));
        if (children.length) {
          await this.writeChildren(tx, actor, meta, row.id, children, false, held.chain!);
          await this.rt.write.finish(tx, this.wctx(actor), meta.name, await this.db(tx, meta).findUnique({ where: { id: row.id } }), null);
        }
        if (files.length) await this.rt.values.bindFiles(tx, meta, row.id, files);
        if (stage && meta.attachments) await this.files.claim(tx, actor, stage, meta.name, row.id);
        const fresh = await this.db(tx, meta).findUnique({ where: { id: row.id }, include: this.relationInclude(meta) });
        return this.scope.strip(meta, actor, this.decorate(meta, fresh));
      }, TX_OPTS),
    );
  }

  async update(meta: EntityMeta, actor: Actor, id: string, body: unknown) {
    // A5: someone a record was shared with to edit may change it, whatever their role may otherwise do
    const sharedToEdit = !meta.access.update.includes(actor.role) && !!meta.share && !!this.registry.sharing && meta.access.detail.includes(actor.role) && (await this.registry.sharing.sharedIds(this.prisma as never, meta, actor, 'edit')).includes(id);
    if (!sharedToEdit) this.allow(meta, 'update', actor);
    if (!meta.updateSchema) throw new NotFoundException();
    // L9: the version the editor saw (the `updatedAt` it read); required where the entity says `version: true`
    const sent = { ...((body ?? {}) as Record<string, unknown>) };
    const since = typeof sent._ifUnchangedSince === 'string' && sent._ifUnchangedSince ? new Date(sent._ifUnchangedSince) : undefined;
    delete sent._ifUnchangedSince;
    if (since && Number.isNaN(since.getTime())) throw new BadRequestException({ message: '_ifUnchangedSince must be a date', statusCode: 400 });
    if (meta.version && !since) throw new BadRequestException({ message: 'Say which version you edited (_ifUnchangedSince: the updatedAt you read)', statusCode: 400 });
    const children = this.takeChildren(meta, sent);
    const parsed = meta.updateSchema.safeParse(sent);
    if (!parsed.success) throw badInput(parsed.error);
    const changes: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(parsed.data as Record<string, unknown>)) if (v !== undefined) changes[k] = v;
    for (const s of meta.system) delete changes[s];
    // A4: a field the caller may not set
    this.scope.assertWritable(meta, actor, changes);
    // who owns the row, and what the caller's row filter pins (A3), don't change
    for (const k of this.scope.ownerKeys(meta, actor)) delete changes[k];
    for (const k of Object.keys(this.scope.rowStamp(meta, actor))) delete changes[k];
    return withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const data: Record<string, unknown> = { ...changes };
        const existing = await this.db(tx, meta).findUnique({ where: { id } });
        if (!existing) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
        await this.scope.assertCanSee(tx, meta, existing, actor, { write: true });
        // L9: someone else saved after the editor opened it: refuse instead of overwriting their change
        if (since && existing.updatedAt instanceof Date && existing.updatedAt.getTime() !== since.getTime()) {
          throw new ConflictException({ message: `Someone changed this ${meta.name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()} after you opened it. Reload to see their change, then try again.`, statusCode: 409, code: 'STALE' });
        }
        // S2: an id it now points at must be one the caller could read
        await this.scope.assertRefs(tx, meta, data, actor);
        const { files } = await this.rt.values.toData(tx, meta, data, 'update', actor, id);
        await this.rt.values.lockParents(tx, meta, [existing, data]);
        if (meta.audit) data.updatedById = actor.system ? null : actor.id;
        const held = children.length ? { chain: new Set([`${meta.name}:${id}`]) } : {};
        await this.rt.write.update(tx, { ...this.wctx(actor), ...held }, meta.name, id, () => this.db(tx, meta).update({ where: { id }, data }), existing);
        if (children.length) {
          await this.writeChildren(tx, actor, meta, id, children, true, held.chain!);
          await this.rt.write.finish(tx, this.wctx(actor), meta.name, await this.db(tx, meta).findUnique({ where: { id } }), existing);
        }
        if (files.length) await this.rt.values.bindFiles(tx, meta, id, files);
        const fresh = await this.db(tx, meta).findUnique({ where: { id }, include: this.relationInclude(meta) });
        return this.scope.strip(meta, actor, this.decorate(meta, fresh));
      }, TX_OPTS),
    );
  }

  // ── L15: child rows written with their parent ──────────────────────────────

  /** The child lists a save carries, taken out of the body and each row checked against its own fields. */
  private takeChildren(meta: EntityMeta, body: Record<string, unknown>): { key: string; meta: EntityMeta; fk: string; rows: Record<string, unknown>[] }[] {
    const out: { key: string; meta: EntityMeta; fk: string; rows: Record<string, unknown>[] }[] = [];
    for (const c of meta.children ?? []) {
      if (!(c.key in body)) continue;
      const v = body[c.key];
      delete body[c.key];
      const fail = (path: (string | number)[], message: string) => new BadRequestException({ message: `${path.join('.')}: ${message}`, statusCode: 400, errors: [{ path, message }] });
      if (!Array.isArray(v)) throw fail([c.key], 'a list of rows');
      if (v.length > 200) throw fail([c.key], 'at most 200 rows');
      const cm = this.registry.entity(c.entity);
      if (!cm.nestedSchema) throw fail([c.key], 'these rows are not written with their parent');
      const rows = v.map((r, i) => {
        const p = cm.nestedSchema!.safeParse(r ?? {});
        if (!p.success) {
          const first = p.error.issues[0];
          throw new BadRequestException({ message: `${[c.key, i, ...first.path].join('.')}: ${first.message}`, statusCode: 400, errors: p.error.issues.map((x) => ({ path: [c.key, i, ...x.path], message: x.message })) });
        }
        return p.data as Record<string, unknown>;
      });
      out.push({ key: c.key, meta: cm, fk: c.fk, rows });
    }
    return out;
  }

  /**
   * Each child row through the write gateway (its own rules, its parent's counts): one with an `id` changed, one
   * without added; on an update (`replace`), the parent's children left out are removed (to the trash, if it keeps one).
   */
  private async writeChildren(tx: Tx, actor: Actor, parent: EntityMeta, parentId: string, groups: ReturnType<CrudService['takeChildren']>, replace: boolean, chain: Set<string>): Promise<void> {
    const ctx: WriteCtx = { actor, depth: 0, cause: 'crud', chain };
    for (const g of groups) {
      const db = this.db(tx, g.meta);
      const live = g.meta.trash ? { trashedAt: null } : {};
      const keep = new Set<string>();
      for (const [i, r] of g.rows.entries()) {
        const { id, ...fields } = r as { id?: string } & Record<string, unknown>;
        for (const s of g.meta.system) delete fields[s];
        this.scope.assertWritable(g.meta, actor, fields);
        if (id) {
          const existing = await db.findFirst({ where: { id, [g.fk]: parentId, ...live } });
          if (!existing) throw new BadRequestException({ message: `${g.key}.${i}: no such row on this ${parent.name.toLowerCase()}`, statusCode: 400, errors: [{ path: [g.key, i, 'id'], message: 'No such row here' }] });
          keep.add(id);
          const data: Record<string, unknown> = { ...fields };
          await this.scope.assertRefs(tx, g.meta, data, actor);
          await this.rt.values.toData(tx, g.meta, data, 'update', actor, id);
          await this.rt.values.lockParents(tx, g.meta, [existing, data]);
          if (g.meta.audit) data.updatedById = actor.system ? null : actor.id;
          await this.rt.write.update(tx, ctx, g.meta.name, id, () => db.update({ where: { id }, data }), existing);
        } else {
          const data: Record<string, unknown> = { ...fields, [g.fk]: parentId };
          await this.scope.assertRefs(tx, g.meta, data, actor);
          await this.rt.values.toData(tx, g.meta, data, 'create', actor);
          if (g.meta.numbering) data[g.meta.numbering.field] = await this.rt.number(tx, g.meta.name, data);
          await this.rt.values.lockParents(tx, g.meta, [data]);
          if (g.meta.audit) data.createdById = data.updatedById = actor.system ? null : actor.id;
          data.createdAt = this.rt.now();
          const row = await this.rt.write.create(tx, ctx, g.meta.name, () => db.create({ data }));
          keep.add(row.id);
        }
      }
      if (replace) {
        const gone: { id: string }[] = await db.findMany({ where: { [g.fk]: parentId, id: { notIn: [...keep] }, ...live }, select: { id: true } });
        for (const x of gone) await this.rt.write.delete(tx, ctx, g.meta.name, x.id);
      }
    }
  }

  async remove(meta: EntityMeta, actor: Actor, id: string): Promise<void> {
    this.allow(meta, 'delete', actor);
    await withTxRetry(() =>
      this.prisma.$transaction(async (tx) => {
        const existing = await this.db(tx, meta).findUnique({ where: { id } });
        if (!existing) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
        await this.scope.assertCanSee(tx, meta, existing, actor, { write: true });
        // delete invariants, the row and its files, then the delete hooks
        await this.rt.write.delete(tx, this.wctx(actor), meta.name, id);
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
      if (!parsed.success) throw badInput(parsed.error);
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
        await this.scope.assertCanSee(tx, meta, existing, actor, { write: true });
        if (t) await this.workflows.httpInTx(tx, meta.name, id, t.action as string, actor, { note: t.note, input: t.input, fields: t.fields });
        if (set && Object.keys(set).length) {
          if (meta.audit) set.updatedById = actor.system ? null : actor.id;
          await this.rt.write.update(tx, this.wctx(actor), meta.name, id, () => db.update({ where: { id }, data: set }));
        }
        const keyOf = async (other: string | null): Promise<string | null | undefined> => {
          if (!other) return null;
          // S2: a neighbour is a card the caller can see
          await this.scope.assertRef(tx, meta.name, other, actor, other === after ? 'after' : 'before');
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
        return this.scope.strip(meta, actor, this.decorate(meta, fresh));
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
    // P28: a picker's own condition (a `ref` input's `where`): fields and plain values, which can only narrow what
    // the caller may see anyway (their scope and row filter still apply)
    if (q.where) and.push(this.pickerWhere(meta, actor, q.where));
    const rows: any[] = await this.db(this.prisma, meta).findMany({
      where: and.length ? { AND: and } : {},
      select: { id: true, ...Object.fromEntries(meta.label.map((f) => [f, true])) },
      orderBy: [{ [meta.label[0] ?? 'id']: 'asc' }],
      take: ids.length ? ids.length : 50,
    });
    return rows.map((r) => ({ value: r.id, label: this.labelOf(meta.name, r) }));
  }

  /** `?where={"state":"OPEN","kind":["A","B"]}` for a picker: known, visible fields; values, lists of them, or null. */
  private pickerWhere(meta: EntityMeta, actor: Actor, raw: string): Record<string, unknown> {
    let w: unknown;
    try {
      w = JSON.parse(raw);
    } catch {
      throw new BadRequestException({ message: 'where must be JSON', statusCode: 400 });
    }
    if (!w || typeof w !== 'object' || Array.isArray(w)) throw new BadRequestException({ message: 'where is an object of fields', statusCode: 400 });
    const hidden = new Set(this.scope.hiddenFor(meta, actor));
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(w as Record<string, unknown>)) {
      const f = meta.fields[k];
      const col = f?.type === 'relation' && !f.many ? f.fk! : k;
      const known = k === 'state' ? !!meta.workflow : !!f && !['json', 'list', 'file', 'geo', 'secret'].includes(f.type) && !f.many;
      if (!known || hidden.has(k)) throw new BadRequestException({ message: `can't filter options by ${k}`, statusCode: 400 });
      const plain = (x: unknown) => x === null || ['string', 'number', 'boolean'].includes(typeof x);
      if (Array.isArray(v) && v.every(plain)) out[col] = { in: v };
      else if (plain(v)) out[col] = v;
      else throw new BadRequestException({ message: `${k}: a value, a list of values or null`, statusCode: 400 });
    }
    return out;
  }

  // ── public (anonymous) reads ──────────────────────────────────────────────

  async publicList(meta: EntityMeta, q: Query) {
    const pub = meta.public;
    if (!pub) throw new NotFoundException();
    // L12: public rows may depend on the moment ("starts after $now")
    const and: Record<string, unknown>[] = [this.rt.fx.resolve(pub.where), ...(meta.trash ? [{ trashedAt: null }] : [])];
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
    // plain reads (S16): anonymous traffic must not hold a transaction per page
    const [rows, total] = await Promise.all([
      this.db(this.prisma, meta).findMany({ where, select: pub.select, orderBy, skip, take: limit }),
      this.db(this.prisma, meta).count({ where }),
    ]);
    return { data: (rows as Record<string, unknown>[]).map((r) => this.rt.values.out(meta, r)), total: total as number, page, limit };
  }

  async publicDetail(meta: EntityMeta, key: string) {
    const pub = meta.public;
    if (!pub) throw new NotFoundException();
    const or: Record<string, unknown>[] = [{ id: key }];
    if (pub.key) or.push({ [pub.key]: key });
    const row = await this.db(this.prisma, meta).findFirst({
      where: { AND: [this.rt.fx.resolve(pub.where), ...(meta.trash ? [{ trashedAt: null }] : []), { OR: or }] },
      select: { ...pub.select, ...pub.include },
    });
    if (!row) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
    return this.rt.values.out(meta, row);
  }
}
