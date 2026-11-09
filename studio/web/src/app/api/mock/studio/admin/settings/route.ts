import { bad, mockRoute, ok } from '../../_lib';
import { LIMIT_RANGES, clampLimit } from 'studio-shared';
import { db, settingsView } from '@/lib/mock/studio/store';

export const GET = mockRoute(async () => {
  return ok(settingsView());
});

/** Like studio/api settings.service `update`: a number outside what is kept saves as the nearest one that is. */
export const PATCH = mockRoute(async (req: Request) => {
  const body = (await req.json().catch(() => null)) as { limits?: Record<string, unknown>; concurrency?: unknown; review?: unknown } | null;
  if (!body || typeof body !== 'object') return bad('Send the settings to change');
  const s = db().settings;
  const l = body.limits ?? {};
  s.limits.turns = clampLimit(l.turns, LIMIT_RANGES.turns) ?? s.limits.turns;
  s.limits.minutes = clampLimit(l.minutes, LIMIT_RANGES.minutes) ?? s.limits.minutes;
  s.limits.gateRounds = clampLimit(l.gateRounds, LIMIT_RANGES.gateRounds) ?? s.limits.gateRounds;
  if (typeof l.costUsd === 'number' && l.costUsd > 0) s.limits.costUsd = Math.min(LIMIT_RANGES.costUsd.max, l.costUsd);
  s.concurrency = clampLimit(body.concurrency, LIMIT_RANGES.concurrency) ?? s.concurrency;
  if (typeof body.review === 'boolean') s.review = body.review;
  return ok(settingsView());
});
