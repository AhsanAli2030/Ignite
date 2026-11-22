import { ConflictException, Injectable } from '@nestjs/common';
import { Clock } from '../../clock';
import { Runtime } from '../../runtime';
import type { Tx } from '../../types';

/** How long an answer is kept for its key. */
const KEEP_MS = 24 * 3_600_000;

/**
 * L9: an action marked `idempotent` answers the same `Idempotency-Key` (a retry after a dropped connection, a double
 * click) with its first answer instead of doing the work twice. The answer is saved in the action's own transaction,
 * so a failed attempt saves nothing and can be tried again with the same key.
 */
@Injectable()
export class IdempotencyService {
  constructor(
    rt: Runtime,
    private clock: Clock,
  ) {
    rt.idempotency = this;
  }

  async find(tx: Tx, userId: string, procedure: string, key: string): Promise<unknown | null> {
    const row = await (tx as any).appIdempotency.findUnique({ where: { userId_procedure_key: { userId, procedure, key } } });
    if (!row || (row.response as { pending?: boolean })?.pending) return null;
    if (this.clock.now().getTime() - new Date(row.createdAt).getTime() > KEEP_MS) return null;
    return row.response;
  }

  /**
   * Take the key before doing the work: a second request with the same key that arrives while the first is still
   * running waits on the database's unique key and then gets 409 (try again, and you'll get the first answer).
   */
  async claim(tx: Tx, userId: string, procedure: string, key: string): Promise<void> {
    try {
      await (tx as any).appIdempotency.deleteMany({ where: { userId, procedure, key, createdAt: { lt: new Date(this.clock.now().getTime() - KEEP_MS) } } });
      await (tx as any).appIdempotency.create({ data: { userId, procedure, key, response: { pending: true }, createdAt: this.clock.now() } });
    } catch (err) {
      if ((err as { code?: string })?.code === 'P2002') throw new ConflictException({ message: 'That request is already being handled — try again in a moment', statusCode: 409 });
      throw err;
    }
  }

  async save(tx: Tx, userId: string, procedure: string, key: string, response: unknown): Promise<void> {
    await (tx as any).appIdempotency.update({ where: { userId_procedure_key: { userId, procedure, key } }, data: { response: JSON.parse(JSON.stringify(response ?? null)) } });
  }
}
