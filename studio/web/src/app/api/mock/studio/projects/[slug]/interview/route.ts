import { bad, conflict, mockRoute, notFound, ok } from '../../../_lib';
import { getSite, isSite, switchToInterview } from '@/lib/mock/studio/site/store';
import { openRun } from '@/lib/mock/studio/batch-runs';
import { paceOf } from '@/lib/mock/studio/real-shape';
import { live } from '@/lib/mock/studio/runs';
import { STUDIO_BUSY } from '@/lib/studio/failure';

type Ctx = { params: Promise<{ slug: string }> };

/**
 * Drops the URL and opens the interview instead (the API's `POST :slug/interview`): the interview opens as a new one does, Studio reading what the person wrote and
 * asking its first round, in plan mode, in the background (batch-runs.ts `openRun`). It answers at once with the project (`thinking`).
 */
export const POST = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  if (!isSite(slug)) return notFound('Not a website');
  if (live(slug)) return conflict(STUDIO_BUSY);
  const r = switchToInterview(slug);
  if (typeof r === 'string') return bad(r);
  void openRun(slug, { pace: paceOf(slug) });
  return ok(getSite(slug) ?? r);
});
