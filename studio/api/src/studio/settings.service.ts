import { Injectable } from '@nestjs/common';
import { statSync } from 'node:fs';
import { PrismaService } from '../prisma/prisma.service';
import { BUILDER_ENTRY, anthropicKey, claudeAuth } from './paths';
import { LIMIT_RANGES, clampLimit } from './shared';

export type Limits = { turns: number; costUsd: number; minutes: number; gateRounds: number; review: boolean };

/** Build limits and concurrency (one StudioSetting row), plus what the Settings screen reports. */
@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async row() {
    return this.prisma.studioSetting.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
  }

  async limits(): Promise<Limits & { concurrency: number }> {
    const r = await this.row();
    // a 0 saved before the least was 1 is read as the least: the screen and the worker then agree with what the server keeps now
    return { turns: r.turns, costUsd: Number(r.costUsd), minutes: r.minutes, gateRounds: clampLimit(r.gateRounds, LIMIT_RANGES.gateRounds) ?? 3, review: r.review, concurrency: r.concurrency };
  }

  apiKeyPresent() {
    return !!anthropicKey();
  }

  async view() {
    const l = await this.limits();
    let builtAt = new Date().toISOString();
    try { builtAt = statSync(BUILDER_ENTRY).mtime.toISOString(); } catch { /* builder not there yet */ }
    return {
      apiKeyPresent: this.apiKeyPresent(),
      auth: claudeAuth(),
      limits: { turns: l.turns, costUsd: l.costUsd, minutes: l.minutes, gateRounds: l.gateRounds },
      concurrency: l.concurrency,
      review: l.review,
      // The runner is a local process for now (spec §11); the "image" is the builder source it runs.
      image: { tag: 'local · studio/builder', builtAt },
    };
  }

  async update(body: { limits?: Partial<Limits>; concurrency?: number; review?: boolean }) {
    const data: Record<string, number | boolean> = {};
    const l = body.limits ?? {};
    const turns = clampLimit(l.turns, LIMIT_RANGES.turns);
    const minutes = clampLimit(l.minutes, LIMIT_RANGES.minutes);
    const gateRounds = clampLimit(l.gateRounds, LIMIT_RANGES.gateRounds);
    const concurrency = clampLimit(body.concurrency, LIMIT_RANGES.concurrency);
    if (turns !== undefined) data.turns = turns;
    if (minutes !== undefined) data.minutes = minutes;
    if (gateRounds !== undefined) data.gateRounds = gateRounds;
    if (concurrency !== undefined) data.concurrency = concurrency;
    if (typeof l.costUsd === 'number' && l.costUsd > 0) data.costUsd = Math.min(LIMIT_RANGES.costUsd.max, l.costUsd);
    if (typeof body.review === 'boolean') data.review = body.review;
    await this.row();
    await this.prisma.studioSetting.update({ where: { id: 1 }, data });
    return this.view();
  }
}
