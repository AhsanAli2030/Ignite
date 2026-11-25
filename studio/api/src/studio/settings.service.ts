import { BadRequestException, Injectable } from '@nestjs/common';
import { statSync } from 'node:fs';
import { PrismaService } from '../prisma/prisma.service';
import { BUILDER_ENTRY, anthropicKey, claudeAuth } from './paths';
import { LIMIT_RANGES, PRICED_MODELS, clampLimit, readInterviewPatch, type InterviewPatch } from './shared';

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

  /** What a look's run is told (a LOOK and a SPEC): with "saved looks only" on, it must use the best-rated saved look. Read at spawn time. */
  async lookEnv(): Promise<NodeJS.ProcessEnv> {
    return (await this.row()).savedLooksOnly ? { STUDIO_LOOK_SAVED_ONLY: '1' } : {};
  }

  apiKeyPresent() {
    return !!anthropicKey();
  }

  /** What the interview will run on: the model and effort chosen in Settings, else the environment's (`env`, which a cleared choice goes back to), and which of the two Settings chose. */
  async interview() {
    const r = await this.row();
    const env = { model: process.env.STUDIO_MODEL_INTERVIEW?.trim() ?? '', effort: process.env.STUDIO_EFFORT_INTERVIEW?.trim() ?? '' };
    return {
      model: r.interviewModel ?? env.model,
      effort: r.interviewEffort ?? env.effort,
      env,
      models: PRICED_MODELS,
      set: { model: !!r.interviewModel, effort: !!r.interviewEffort },
    };
  }

  /** The interviewer's environment for what Settings chose (nothing for what it did not: the environment's own then reaches it). Never reaches a build. */
  async interviewEnv(): Promise<NodeJS.ProcessEnv> {
    const r = await this.row();
    return { ...(r.interviewModel ? { STUDIO_MODEL_INTERVIEW: r.interviewModel } : {}), ...(r.interviewEffort ? { STUDIO_EFFORT_INTERVIEW: r.interviewEffort } : {}) };
  }

  async view() {
    const l = await this.limits();
    const r = await this.row();
    let builtAt = new Date().toISOString();
    try { builtAt = statSync(BUILDER_ENTRY).mtime.toISOString(); } catch { /* builder not there yet */ }
    return {
      apiKeyPresent: this.apiKeyPresent(),
      auth: claudeAuth(),
      limits: { turns: l.turns, costUsd: l.costUsd, minutes: l.minutes, gateRounds: l.gateRounds },
      concurrency: l.concurrency,
      review: l.review,
      savedLooksOnly: r.savedLooksOnly ?? false,
      interview: await this.interview(),
      // The runner is a local process for now (spec §11); the "image" is the builder source it runs.
      image: { tag: 'local · studio/builder', builtAt },
    };
  }

  async update(body: { limits?: Partial<Limits>; concurrency?: number; review?: boolean; savedLooksOnly?: boolean; interview?: InterviewPatch }) {
    const chosen = readInterviewPatch(body.interview);
    if (chosen.error !== undefined) throw new BadRequestException(chosen.error);   // before anything is saved: a refused change changes nothing
    const data: Record<string, number | boolean | string | null> = {};
    if (chosen.patch.model !== undefined) data.interviewModel = chosen.patch.model;
    if (chosen.patch.effort !== undefined) data.interviewEffort = chosen.patch.effort;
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
    if (typeof body.savedLooksOnly === 'boolean') data.savedLooksOnly = body.savedLooksOnly;
    await this.row();
    await this.prisma.studioSetting.update({ where: { id: 1 }, data });
    return this.view();
  }
}
