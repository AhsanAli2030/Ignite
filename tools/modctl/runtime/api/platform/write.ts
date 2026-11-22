import { HttpException, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { AppRegistry } from './registry';
import { Runtime } from './runtime';
import type { Behaviour, EntityMeta, StepCtx, Tx } from './types';

/** Hooks that write, which run hooks that write …: the same limit as triggered transitions. */
export const RULE_DEPTH_MAX = 6;

/** Who asked for a write, as far as the rules care: the caller's context (actor, depth, cause, the rows already being written). */
export type WriteCtx = Pick<StepCtx, 'actor' | 'depth' | 'cause'> & Partial<Pick<StepCtx, 'via' | 'chain'>>;

/** Something that runs after every write that passed its rules (the audit log, versions …), registered by a feature. */
export interface WritePlugin {
  name: string;
  /** Called with the finished row, the row before (null on create) and what happened. */
  afterWrite?(tx: Tx, ctx: WriteCtx, meta: EntityMeta, row: any, old: any, op: 'create' | 'update'): Promise<void>;
  afterDelete?(tx: Tx, ctx: WriteCtx, meta: EntityMeta, old: any): Promise<void>;
}

const same = (a: unknown, b: unknown): boolean => {
  if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') return JSON.stringify(a) === JSON.stringify(b);
  return a === b;
};

/**
 * The one way an app's rows are written (S1). CRUD endpoints, compiled workflow steps, transitions, sign-up,
 * capabilities and code modules all call it, so an entity's rules hold whoever writes:
 *
 *   write → `onCreate` / `onUpdate` / `onChange.<field>` hooks → invariants → plugins (audit …)
 *   (delete: the delete invariants first, then the delete, then `onDelete`)
 *
 * A direct edit (CRUD, `cause: 'crud'`) also runs `afterWrite` / `afterDelete` and the `edit` invariants, as it
 * always did: specs wrote those for people editing a record, and keep counters right in their workflows themselves.
 *
 * The caller keeps the Prisma call itself (passed in as `write`), so the data it writes stays type-checked. Hooks
 * see `$old` (the row before). A hook that writes to the very row whose hooks are running doesn't run them again:
 * the outer run checks the invariants on the finished row. An entity with no rules is written straight through.
 *
 * `APP_RULES=warn` (for a sweep of older apps) logs an invariant that a non-CRUD write breaks instead of refusing it.
 */
@Injectable()
export class WriteGateway {
  private readonly log = new Logger('Rules');
  readonly mode: 'enforce' | 'warn' = process.env.APP_RULES === 'warn' ? 'warn' : 'enforce';
  /** invariants a non-CRUD write broke while in warn mode (read by the test hooks) */
  readonly warnings: string[] = [];
  private readonly plugins: WritePlugin[] = [];

  constructor(
    private registry: AppRegistry,
    private rt: Runtime,
  ) {
    rt.write = this;
  }

  use(plugin: WritePlugin): void {
    if (!this.plugins.some((p) => p.name === plugin.name)) this.plugins.push(plugin);
  }

  private db(tx: Tx, meta: EntityMeta): any {
    return (tx as any)[meta.delegate];
  }

  /** True when writing this entity runs anything besides the write itself (`crud`: a direct edit, which also runs `afterWrite`). */
  hasRules(meta: EntityMeta, crud = true): boolean {
    const h = meta.hooks ?? {};
    const i = meta.invariants ?? {};
    return !!(
      meta.stamps ||
      meta.feeds?.length ||
      (crud && (h.afterWrite || h.afterDelete || i.edit)) ||
      h.onCreate ||
      h.onUpdate ||
      h.onDelete ||
      (h.onChange && Object.keys(h.onChange).length) ||
      i.create ||
      i.update ||
      i.delete ||
      (this.plugins.length && this.plugins.some((p) => meta.plugins?.includes(p.name)))
    );
  }

  /** A new row: its creation event, live update, then the rules. */
  async create<R extends { id: string }>(tx: Tx, ctx: WriteCtx, entity: string, write: () => Promise<R>): Promise<R> {
    const meta = this.registry.entity(entity);
    const row = await write();
    await this.rt.created(tx, ctx.actor, entity, row.id, ctx.cause && ctx.cause !== 'crud' ? ctx.cause : null);
    this.rt.touched(entity);
    return (await this.after(tx, ctx, meta, row, null, 'create')) as R;
  }

  /** One row changed by id. `old` is the row before, when the caller already has it. */
  async update<R extends { id: string }>(tx: Tx, ctx: WriteCtx, entity: string, id: string, write: () => Promise<R>, old?: unknown): Promise<R> {
    const meta = this.registry.entity(entity);
    const before = old ?? (this.hasRules(meta, ctx.cause === 'crud') ? await this.db(tx, meta).findUnique({ where: { id } }) : null);
    const row = await write();
    this.rt.touched(entity);
    return (await this.after(tx, ctx, meta, row, before, 'update')) as R;
  }

  /**
   * Many rows by a condition (the `update` step). With no rules, one `updateMany`. With rules, the rows are found
   * first (at most 1000) and changed one at a time by the same condition, so a claim stays exact (of two people at
   * once, one gets it) and each changed row's rules run. Returns how many rows changed.
   */
  async updateMany<W extends object>(tx: Tx, ctx: WriteCtx, entity: string, where: W, write: (where: W) => Promise<{ count: number }>): Promise<number> {
    const meta = this.registry.entity(entity);
    if (!this.hasRules(meta, ctx.cause === 'crud')) {
      const r = await write(where);
      if (r.count) this.rt.touched(entity);
      return r.count;
    }
    const db = this.db(tx, meta);
    const ids: string[] = (await db.findMany({ where, select: { id: true }, orderBy: { id: 'asc' }, take: 1001 })).map((r: { id: string }) => r.id);
    if (ids.length > 1000) this.rt.fail(409, `That would change more than 1000 ${meta.name} records at once`);
    let n = 0;
    for (const id of ids) {
      const before = await db.findUnique({ where: { id } });
      const r = await write({ AND: [where, { id }] } as unknown as W);
      if (!r.count) continue;
      n += r.count;
      await this.after(tx, ctx, meta, await db.findUnique({ where: { id } }), before, 'update');
    }
    if (n) this.rt.touched(entity);
    return n;
  }

  /** A guarded counter change (the `adjust` step). Null when the guard refused it (nothing changed). */
  async adjust(tx: Tx, ctx: WriteCtx, entity: string, id: string, write: () => Promise<{ count: number }>): Promise<any | null> {
    const meta = this.registry.entity(entity);
    const rules = this.hasRules(meta, ctx.cause === 'crud');
    const before = rules ? await this.db(tx, meta).findUnique({ where: { id } }) : null;
    const r = await write();
    if (!r.count) return null;
    this.rt.touched(entity);
    const row = await this.db(tx, meta).findUnique({ where: { id } });
    return rules ? this.after(tx, ctx, meta, row, before, 'update') : row;
  }

  /** Remove a row: its delete invariants first (they may refuse), then the row and its files, then the delete hooks. */
  async delete(tx: Tx, ctx: WriteCtx, entity: string, id: string, write?: () => Promise<unknown>, o: { purge?: boolean } = {}): Promise<boolean> {
    const meta = this.registry.entity(entity);
    const db = this.db(tx, meta);
    const row = await db.findUnique({ where: { id } });
    if (!row) return false;
    // P5: emptying the trash removes for good what its delete already ran the rules for
    if (o.purge) {
      await db.delete({ where: { id } });
      if (meta.attachments || Object.values(meta.fields).some((f) => f.type === 'file' || (f.type === 'list' && f.of === 'file'))) await this.rt.files.dropFor(tx, { entity: meta.name, recordId: id });
      this.rt.touched(entity);
      return true;
    }
    if (meta.trash && row.trashedAt) return false;
    const crud = ctx.cause === 'crud';
    const c = this.hasRules(meta, crud) ? this.hookCtx(tx, ctx, meta, row, row) : null;
    if (c) await this.check(meta.invariants?.delete, c, ctx);
    if (meta.trash) {
      // P5: into the trash, with the children that keep one (the same moment, so a restore brings back exactly them)
      const at = this.rt.now();
      await this.trashTree(tx, meta, [id], at, ctx.actor.system ? null : ctx.actor.id);
      this.rt.touched(entity);
      if (c) {
        await meta.hooks?.onDelete?.(c);
        if (crud) await meta.hooks?.afterDelete?.(c);
      }
      await this.rt.values.rollups(tx, ctx, meta, null, row);
      for (const p of this.plugins) if (meta.plugins?.includes(p.name)) await p.afterDelete?.(tx, ctx, meta, row);
      return true;
    }
    // D13: parents elsewhere that lose children deleted along with this row (onDelete Cascade)
    const cascaded = meta.cascades?.length ? await this.rt.values.cascadeParents(tx, meta, id) : [];
    await this.rt.values.lockParents(tx, meta, [row]);
    await (write ? write() : db.delete({ where: { id } }));
    // a record's files go with it: its attachments and the files its file fields held
    if (meta.attachments || Object.values(meta.fields).some((f) => f.type === 'file' || (f.type === 'list' && f.of === 'file'))) await this.rt.files.dropFor(tx, { entity: meta.name, recordId: id });
    this.rt.touched(entity);
    if (c) {
      await meta.hooks?.onDelete?.(c);
      if (crud) await meta.hooks?.afterDelete?.(c);
    }
    await this.rt.values.rollups(tx, ctx, meta, null, row);
    for (const p of cascaded) await this.rt.values.recount(tx, ctx, this.registry.entity(p.parent), p.id);
    for (const p of this.plugins) if (meta.plugins?.includes(p.name)) await p.afterDelete?.(tx, ctx, meta, row);
    return true;
  }

  /** The entities whose rows go with a row of `meta` when it is deleted (onDelete Cascade), and that keep a trash. */
  private trashChildren(meta: EntityMeta): { meta: EntityMeta; fk: string }[] {
    const out: { meta: EntityMeta; fk: string }[] = [];
    for (const m of this.registry.entities.values()) {
      if (!m.trash) continue;
      for (const rel of Object.values(m.relations)) if (rel.target === meta.name && rel.cascade) out.push({ meta: m, fk: rel.fk });
    }
    return out;
  }

  private async trashTree(tx: Tx, meta: EntityMeta, ids: string[], at: Date, by: string | null, depth = 0): Promise<void> {
    if (!ids.length || depth > 6) return;
    await this.db(tx, meta).updateMany({ where: { id: { in: ids }, trashedAt: null }, data: { trashedAt: at, trashedById: by } });
    for (const ch of this.trashChildren(meta)) {
      const kids: string[] = (await this.db(tx, ch.meta).findMany({ where: { [ch.fk]: { in: ids }, trashedAt: null }, select: { id: true } })).map((r: { id: string }) => r.id);
      await this.trashTree(tx, ch.meta, kids, at, by, depth + 1);
      if (kids.length) this.rt.touched(ch.meta.name);
    }
  }

  /** P5: a row back from the trash, with the children that went in with it; counts that it feeds are worked out again. */
  async restore(tx: Tx, ctx: WriteCtx, entity: string, id: string): Promise<any> {
    const meta = this.registry.entity(entity);
    const row = await this.db(tx, meta).findUnique({ where: { id } });
    if (!row?.trashedAt) return null;
    const at: Date = row.trashedAt;
    const back = async (m: EntityMeta, ids: string[], depth: number) => {
      if (!ids.length || depth > 6) return;
      await this.db(tx, m).updateMany({ where: { id: { in: ids }, trashedAt: at }, data: { trashedAt: null, trashedById: null } });
      for (const ch of this.trashChildren(m)) {
        const kids: string[] = (await this.db(tx, ch.meta).findMany({ where: { [ch.fk]: { in: ids }, trashedAt: at }, select: { id: true } })).map((r: { id: string }) => r.id);
        await back(ch.meta, kids, depth + 1);
        if (kids.length) {
          this.rt.touched(ch.meta.name);
          for (const k of kids) await this.rt.values.rollups(tx, ctx, ch.meta, await this.db(tx, ch.meta).findUnique({ where: { id: k } }), null);
        }
      }
    };
    await back(meta, [id], 0);
    const now = await this.db(tx, meta).findUnique({ where: { id } });
    await this.rt.values.rollups(tx, ctx, meta, now, null);
    this.rt.touched(entity);
    return now;
  }

  /** A state machine moved the record (`before` → `after`): `onChange.state` and the other rules, on the finished row. */
  async transitioned(tx: Tx, ctx: WriteCtx, entity: string, before: unknown, after: any): Promise<any> {
    const meta = this.registry.entity(entity);
    if (!after || !this.hasRules(meta, ctx.cause === 'crud')) return after;
    return this.after(tx, ctx, meta, after, before, 'update');
  }

  /**
   * Run a record's rules now, for a write whose rules were held back until the record was complete (an order
   * placed with its lines: `old` null means it was created). The caller's chain must not hold the record itself.
   */
  async finish(tx: Tx, ctx: WriteCtx, entity: string, row: any, old: any | null): Promise<any> {
    const meta = this.registry.entity(entity);
    if (!row || !this.hasRules(meta, ctx.cause === 'crud')) return row;
    return this.after(tx, ctx, meta, row, old, old ? 'update' : 'create');
  }

  /** The context a hook or invariant runs in; null when this row's rules are already running further up. */
  private hookCtx(tx: Tx, ctx: WriteCtx, meta: EntityMeta, row: any, old: any): StepCtx | null {
    const key = `${meta.name}:${row.id}`;
    if (ctx.chain?.has(key)) return null;
    const depth = (ctx.depth ?? 0) + 1;
    if (depth > RULE_DEPTH_MAX) throw new InternalServerErrorException(`rule chain too deep at ${key}`);
    return { tx, rt: this.rt, actor: ctx.actor, row, old, input: {}, note: null, depth, cause: ctx.cause, via: ctx.via, chain: new Set([...(ctx.chain ?? []), key]) };
  }

  private changed(meta: EntityMeta, old: any, row: any, field: string): boolean {
    if (!old) return false;
    const f = meta.fields[field];
    const k = f?.type === 'relation' && f.fk ? f.fk : field;
    return !same(old[k], row[k]);
  }

  private async after(tx: Tx, ctx: WriteCtx, meta: EntityMeta, row: any, old: any, op: 'create' | 'update'): Promise<any> {
    const crud = ctx.cause === 'crud';
    if (!row || !this.hasRules(meta, crud)) return row;
    const c = this.hookCtx(tx, ctx, meta, row, old);
    // a hook of this very row wrote to it: the run further up finishes the job on the finished row
    if (!c) return row;
    // what the server keeps on the row (slug, code, computed values, tree path …), before anyone judges it
    if (meta.stamps) c.row = await this.rt.values.stamp(tx, meta, c.row, old, c);
    const stamped = c.row;
    const h = meta.hooks ?? {};
    if (op === 'create') await h.onCreate?.(c);
    else {
      await h.onUpdate?.(c);
      for (const [field, fn] of Object.entries(h.onChange ?? {})) if (this.changed(meta, old, c.row, field)) await fn(c);
    }
    // a direct edit's own hook (CRUD only, as it always was): it can fill in what the row is judged on
    if (crud) await h.afterWrite?.(c);
    // a hook changed the row: its kept values follow
    if (meta.stamps && c.row !== stamped) c.row = await this.rt.values.stamp(tx, meta, c.row, old, c);
    await this.check(op === 'create' ? meta.invariants?.create : meta.invariants?.update, c, ctx);
    // a lock on direct edits ("no changes once shipped"): only when someone edits the record itself
    if (crud && op === 'update') await this.check(meta.invariants?.edit, c, ctx);
    // D13: the parents this row counts towards (each written through here, so their own rules hold too)
    if (meta.feeds?.length) await this.rt.values.rollups(tx, c, meta, c.row, old);
    for (const p of this.plugins) if (meta.plugins?.includes(p.name)) await p.afterWrite?.(tx, ctx, meta, c.row, old, op);
    return c.row;
  }

  private async check(fn: Behaviour | undefined, c: StepCtx, origin: WriteCtx): Promise<void> {
    if (!fn) return;
    if (this.mode === 'enforce' || origin.cause === 'crud') return fn(c);
    try {
      await fn(c);
    } catch (err) {
      if (!(err instanceof HttpException)) throw err;
      const why = `${(err.getResponse() as { message?: string })?.message ?? err.message} (${origin.cause})`;
      this.warnings.push(why);
      this.log.warn(`[APP_RULES=warn] a rule this write would break: ${why}`);
    }
  }
}
