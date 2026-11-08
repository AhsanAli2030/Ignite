import { bad, mockRoute, ok } from '../../_lib';
import { db } from '@/lib/mock/studio/store';

export const GET = mockRoute(async () => {
  return ok(db().settings);
});

/** Like studio/api settings.service `update`: a number outside what is kept saves as the nearest one that is. */
export const PATCH = mockRoute(async (req: Request) => {
  const body = (await req.json().catch(() => null)) as { limits?: Record<string, unknown>; concurrency?: unknown; review?: unknown } | null;
  if (!body || typeof body !== 'object') return bad('Send the settings to change');
  const s = db().settings;
  const int = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : undefined);
  const l = body.limits ?? {};
  s.limits.turns = int(l.turns, 10, 1000) ?? s.limits.turns;
  s.limits.minutes = int(l.minutes, 5, 600) ?? s.limits.minutes;
  s.limits.gateRounds = int(l.gateRounds, 0, 10) ?? s.limits.gateRounds;
  if (typeof l.costUsd === 'number' && l.costUsd > 0) s.limits.costUsd = Math.min(500, l.costUsd);
  s.concurrency = int(body.concurrency, 1, 4) ?? s.concurrency;
  if (typeof body.review === 'boolean') s.review = body.review;
  return ok(s);
});
