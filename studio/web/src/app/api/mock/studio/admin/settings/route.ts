import { bad, mockRoute, ok } from '../../_lib';
import { LIMIT_RANGES, clampLimit, readInterviewPatch } from 'studio-shared';
import { db, settingsView } from '@/lib/mock/studio/store';

export const GET = mockRoute(async () => {
  return ok(settingsView());
});

/** Like studio/api settings.service `update`: a number outside what is kept saves as the nearest one that is. */
export const PATCH = mockRoute(async (req: Request) => {
  const body = (await req.json().catch(() => null)) as { limits?: Record<string, unknown>; concurrency?: unknown; review?: unknown; savedLooksOnly?: unknown; interview?: unknown } | null;
  if (!body || typeof body !== 'object') return bad('Send the settings to change');
  const chosen = readInterviewPatch(body.interview);
  if (chosen.error !== undefined) return bad(chosen.error);   // before anything is saved, as the API does
  const s = db().settings;
  for (const k of ['model', 'effort'] as const) {
    if (chosen.patch[k] === undefined) continue;
    s.interview[k] = chosen.patch[k] ?? s.interview.env[k];
    s.interview.set[k] = chosen.patch[k] !== null;
  }
  const l = body.limits ?? {};
  s.limits.turns = clampLimit(l.turns, LIMIT_RANGES.turns) ?? s.limits.turns;
  s.limits.minutes = clampLimit(l.minutes, LIMIT_RANGES.minutes) ?? s.limits.minutes;
  s.limits.gateRounds = clampLimit(l.gateRounds, LIMIT_RANGES.gateRounds) ?? s.limits.gateRounds;
  if (typeof l.costUsd === 'number' && l.costUsd > 0) s.limits.costUsd = Math.min(LIMIT_RANGES.costUsd.max, l.costUsd);
  s.concurrency = clampLimit(body.concurrency, LIMIT_RANGES.concurrency) ?? s.concurrency;
  if (typeof body.review === 'boolean') s.review = body.review;
  if (typeof body.savedLooksOnly === 'boolean') s.savedLooksOnly = body.savedLooksOnly;
  return ok(settingsView());
});
