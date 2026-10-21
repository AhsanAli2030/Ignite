import { Injectable } from '@nestjs/common';
import type { Tx } from './types';

/**
 * Human-readable numbers (SC-100001, RMA-000042). One `AppSequence` row per
 * sequence; `next` increments it inside the caller's transaction, so the row
 * lock serialises concurrent allocations and a rollback gives the number back.
 */
@Injectable()
export class SequenceService {
  async next(tx: Tx, name: string, start = 1): Promise<number> {
    await tx.appSequence.upsert({ where: { name }, create: { name, value: start - 1 }, update: {} });
    const row = await tx.appSequence.update({ where: { name }, data: { value: { increment: 1 } } });
    return row.value;
  }

  async format(tx: Tx, cfg: { seq: string; prefix: string; pad: number; start: number }): Promise<string> {
    const n = await this.next(tx, cfg.seq, cfg.start);
    return `${cfg.prefix}${String(n).padStart(cfg.pad, '0')}`;
  }
}
