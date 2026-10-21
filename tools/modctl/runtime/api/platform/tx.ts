/**
 * Transaction helpers. Every write path (CRUD, transitions, procedures,
 * checkout) runs as ONE interactive transaction; MySQL may abort one as a
 * deadlock victim under concurrency (Prisma P2034), so the whole root call is
 * retried with a short backoff.
 */
export const TX_OPTS = {
  timeout: Number(process.env.WORKFLOW_TX_TIMEOUT_MS ?? 15_000),
  maxWait: 10_000,
};

const RETRYABLE = new Set(['P2034']);

export async function withTxRetry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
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
