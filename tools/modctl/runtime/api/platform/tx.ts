/**
 * Transaction helpers. Every write path (CRUD, transitions, procedures,
 * checkout) runs as ONE interactive transaction; MySQL may abort one as a
 * deadlock victim under concurrency (Prisma P2034), so the whole root call is
 * retried with a short backoff.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
export const TX_OPTS = {
  timeout: Number(process.env.WORKFLOW_TX_TIMEOUT_MS ?? 15_000),
  maxWait: 10_000,
  // Every read sees what has been committed by then. A step that claims a row (`update` with `require`) waits for whoever holds
  // it; at MySQL's default (repeatable read) the reads after that wait would still see the rows as they were when the transaction
  // began, so two people claiming the same thing could each find it free.
  isolationLevel: 'ReadCommitted' as const,
};

const RETRYABLE = new Set(['P2034']);

/** What a write asked to happen once it has committed (a live event, a file to delete). One buffer per attempt. */
const pending = new AsyncLocalStorage<(() => void | Promise<void>)[]>();

/**
 * Runs `fn` after the write it is called from commits, and never if that write rolls back or is retried. Outside a
 * write it runs straight away. A failure in `fn` is logged: what has committed stays committed.
 */
export function afterCommit(fn: () => void | Promise<void>): void {
  const buffer = pending.getStore();
  if (buffer) buffer.push(fn);
  else void run(fn);
}

async function run(fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    console.warn('[afterCommit]', (err as Error)?.message ?? err);
  }
}

export async function withTxRetry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  // a write inside a write joins the outer one's buffer: only the outermost commit counts
  if (pending.getStore()) return attempts(fn, tries);
  return attempts(async () => {
    const buffer: (() => void | Promise<void>)[] = [];
    const out = await pending.run(buffer, fn);
    for (const f of buffer) void run(f);
    return out;
  }, tries);
}

async function attempts<T>(fn: () => Promise<T>, tries: number): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      const msg = String((err as Error)?.message ?? '');
      const deadlock = (code && RETRYABLE.has(code)) || /deadlock|lock wait timeout|write conflict/i.test(msg);
      if (!deadlock || attempt >= tries) throw err;
      await new Promise((r) => setTimeout(r, 20 * attempt + Math.floor(Math.random() * 30)));
    }
  }
}
