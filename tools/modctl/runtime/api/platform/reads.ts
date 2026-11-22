import { BadRequestException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CrudService } from './crud';
import { AppRegistry } from './registry';
import { Runtime } from './runtime';
import { ScopeService } from './scope';
import type { Actor, StepCtx, Tx } from './types';

export type ReadQuery = Record<string, string | undefined>;
export type ReadRow = { id: string } & Record<string, unknown>;

/**
 * A named read: rows worked out by the server for this moment, which a page can list. A capability's reads (the
 * dispatch ones) bring their own `run`; a read the spec declares (L16, `backend.reads`) is a query over one entity:
 * its condition (which may use the caller's inputs, `$actor.id`, `$now`), its order and its limit, over only the rows
 * the caller may see — and for a public read, only its public fields.
 */
export interface ReadDef {
  public: boolean;
  roles: string[];
  required: string[];
  run?: (q: ReadQuery, actor: Actor | undefined) => Promise<ReadRow[]>;
  entity?: {
    name: string;
    /** each input's type, to read the query string as */
    input: Record<string, 'int' | 'string' | 'date' | 'datetime' | 'boolean'>;
    where?: (ctx: StepCtx) => Promise<Record<string, unknown>>;
    orderBy: Record<string, 'asc' | 'desc'>[];
    limit: number;
  };
}

const VISITOR: Actor = Object.freeze({ id: 'visitor', role: 'VISITOR' });

@Injectable()
export class ReadsService {
  constructor(
    private registry: AppRegistry,
    private prisma: PrismaService,
    private rt: Runtime,
    private scope: ScopeService,
    private crud: CrudService,
  ) {}

  async run(name: string, actor: Actor | undefined, q: ReadQuery): Promise<{ data: ReadRow[]; total: number }> {
    const read = this.registry.reads.get(name);
    if (!read) throw new NotFoundException({ message: `No read "${name}"`, statusCode: 404 });
    if (!read.public) {
      if (!actor) throw new UnauthorizedException({ message: 'Please sign in', statusCode: 401 });
      if (!read.roles.includes(actor.role)) throw new ForbiddenException({ message: 'You are not allowed to do that', statusCode: 403 });
    }
    for (const k of read.required) if (q[k] === undefined || q[k] === '') throw new BadRequestException({ message: `"${k}" is required`, statusCode: 400, errors: [{ path: [k], message: 'Required' }] });
    const data = read.entity ? await this.entityRows(read, actor, q) : await read.run!(q, actor);
    return { data, total: data.length };
  }

  /** The caller's inputs, read as their types (a wrong one is a 400 on that input). */
  private inputs(types: Record<string, string>, q: ReadQuery): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [k, t] of Object.entries(types)) {
      const raw = q[k];
      if (raw === undefined || raw === '') continue;
      const bad = (what: string) => {
        throw new BadRequestException({ message: `${k} must be ${what}`, statusCode: 400, errors: [{ path: [k], message: `Must be ${what}` }] });
      };
      if (t === 'int') {
        if (!/^-?\d+$/.test(raw)) bad('a whole number');
        out[k] = Number(raw);
      } else if (t === 'boolean') {
        if (raw !== 'true' && raw !== 'false') bad('true or false');
        out[k] = raw === 'true';
      } else if (t === 'date' || t === 'datetime') {
        const d = new Date(raw);
        if (Number.isNaN(d.getTime())) bad('a date');
        out[k] = d;
      } else out[k] = raw;
    }
    return out;
  }

  private async entityRows(read: ReadDef, actor: Actor | undefined, q: ReadQuery): Promise<ReadRow[]> {
    const spec = read.entity!;
    const meta = this.registry.entity(spec.name);
    const who = actor ?? VISITOR;
    const ctx = { tx: this.prisma as unknown as Tx, rt: this.rt, actor: who, row: null, input: this.inputs(spec.input, q), note: null, depth: 0, cause: `read:${spec.name}` } as StepCtx;
    const and: Record<string, unknown>[] = [];
    if (spec.where) and.push(await spec.where(ctx));
    const db = (this.prisma as any)[meta.delegate];
    if (read.public) {
      const pub = meta.public!;
      and.push(this.rt.fx.resolve(pub.where));
      const rows: Record<string, unknown>[] = await db.findMany({ where: { AND: and }, select: pub.select, orderBy: [...spec.orderBy, { id: 'asc' }], take: spec.limit });
      return rows.map((r) => this.rt.values.out(meta, r) as ReadRow);
    }
    // the caller's own rows only (their scope, their role's row filter); fields they may not see never leave
    const sw = await this.scope.where(this.prisma as unknown as Tx, meta, who);
    if (Object.keys(sw).length) and.push(sw);
    const rows: unknown[] = await db.findMany({ where: { AND: and }, include: this.crud.relationInclude(meta), orderBy: [...spec.orderBy, { id: 'asc' }], take: spec.limit });
    return rows.map((r) => this.scope.strip(meta, who, this.crud.decorate(meta, r)) as ReadRow);
  }
}
