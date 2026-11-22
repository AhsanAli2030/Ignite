import { Logger } from '@nestjs/common';
import type { Actor, StepCtx, Tx } from './types';

/** Writes made through the write gateway, so the entity's rules run (S20). Each takes the Prisma call itself. */
export interface CodeWrite {
  create<R extends { id: string }>(entity: string, write: () => Promise<R>): Promise<R>;
  update<R extends { id: string }>(entity: string, id: string, write: () => Promise<R>): Promise<R>;
  updateMany<W extends object>(entity: string, where: W, write: (where: W) => Promise<{ count: number }>): Promise<number>;
  delete(entity: string, id: string): Promise<boolean>;
}

/** All a checked module gets: the transaction it runs in, who is asking, what they sent and the record it acts on. */
export interface CodeCtx<I = Record<string, unknown>> {
  /** Reads, and writes to platform tables. Writing an entity's rows here skips its rules: use `write`. */
  tx: Tx;
  /** Writes to the app's entities, through the write gateway: hooks, invariants and the audit log run. */
  write: CodeWrite;
  actor: Actor;
  input: I;
  row: any;
  now: Date;
  settings: Record<string, unknown>;
  /** Stops the whole action with this message; everything it did is rolled back. */
  fail(status: 400 | 403 | 404 | 409 | 422, message: string): never;
}

const WRITES = new Set(['create', 'createMany', 'createManyAndReturn', 'update', 'updateMany', 'updateManyAndReturn', 'upsert', 'delete', 'deleteMany']);
const log = new Logger('CodeModules');
const warned = new Set<string>();

/**
 * The transaction a module sees: the same one, but a write straight to an app entity's delegate is reported once
 * (it skips the entity's rules; `c.write` keeps them). A warning for now, since older modules write directly.
 */
function watched(tx: Tx, appDelegates: ReadonlySet<string>): Tx {
  return new Proxy(tx as object, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof prop !== 'string' || !appDelegates.has(prop) || !value || typeof value !== 'object') return value;
      return new Proxy(value as object, {
        get(d, m) {
          const fn = Reflect.get(d, m);
          if (typeof fn !== 'function') return fn;
          if (typeof m === 'string' && WRITES.has(m)) {
            return (...args: unknown[]) => {
              const key = `${prop}.${m}`;
              if (!warned.has(key)) {
                warned.add(key);
                log.warn(`a code module calls tx.${key} directly: the entity's rules (hooks, invariants, audit) don't run — use c.write`);
              }
              return (fn as (...a: unknown[]) => unknown).apply(d, args);
            };
          }
          return (fn as (...a: unknown[]) => unknown).bind(d);
        },
      });
    },
  }) as Tx;
}

export function codeCtx<I = Record<string, unknown>>(ctx: StepCtx): CodeCtx<I> {
  const rt = ctx.rt;
  const appDelegates = new Set([...rt.registry.entities.values()].map((m) => m.delegate));
  return {
    tx: watched(ctx.tx, appDelegates),
    write: {
      create: (entity, write) => rt.write.create(ctx.tx, ctx, entity, write),
      update: (entity, id, write) => rt.write.update(ctx.tx, ctx, entity, id, write),
      updateMany: (entity, where, write) => rt.write.updateMany(ctx.tx, ctx, entity, where, write),
      delete: (entity, id) => rt.write.delete(ctx.tx, ctx, entity, id),
    },
    actor: ctx.actor,
    input: ctx.input as I,
    row: ctx.row,
    now: rt.now(),
    settings: rt.registry.settings,
    fail: (status, message) => rt.fail(status, message),
  };
}
