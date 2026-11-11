import type { Actor, StepCtx, Tx } from './types';

/** All a checked module gets: the transaction it runs in, who is asking, what they sent and the record it acts on. */
export interface CodeCtx<I = Record<string, unknown>> {
  tx: Tx;
  actor: Actor;
  input: I;
  row: any;
  now: Date;
  settings: Record<string, unknown>;
  /** Stops the whole action with this message; everything it did is rolled back. */
  fail(status: 400 | 403 | 404 | 409 | 422, message: string): never;
}

export function codeCtx<I = Record<string, unknown>>(ctx: StepCtx): CodeCtx<I> {
  return {
    tx: ctx.tx,
    actor: ctx.actor,
    input: ctx.input as I,
    row: ctx.row,
    now: ctx.rt.now(),
    settings: ctx.rt.registry.settings,
    fail: (status, message) => ctx.rt.fail(status, message),
  };
}
