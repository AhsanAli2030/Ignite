import { conflict, mockRoute, notFound, ok } from '../../../../_lib';
import { getProject, interviewOf, latestBrief } from '@/lib/mock/studio/store';
import { isSite } from '@/lib/mock/studio/site/store';
import { openRun } from '@/lib/mock/studio/batch-runs';
import { paceOf } from '@/lib/mock/studio/real-shape';
import { live } from '@/lib/mock/studio/runs';
import { STUDIO_BUSY } from '@/lib/studio/failure';

type Ctx = { params: Promise<{ slug: string }> };

/** What the route says when nothing waits to be tried again (the API's, word for word). */
const NOTHING_TO_RETRY = 'Nothing is waiting to be tried again.';

/**
 * Try again (the API's `POST :slug/interview/retry`): an app's read, run again in the background, as the first one is (batch-runs.ts `openRun`). For a read that stopped
 * (the interview is stalled, with its reason on the project), and for an older interview that asked one question a turn and never finished, wrapped up in one read
 * ("Finish the brief"). It answers at once with the project (`thinking`); the page follows the read. 409 for anything else and while Studio is busy; 404 for a website.
 */
export const POST = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  if (isSite(slug)) return notFound('This project isn’t an app');
  if (!latestBrief(slug)) return notFound('No such project');
  const { state } = interviewOf(slug);
  if (state !== 'stalled' && state !== 'legacy') return conflict(state === 'reading' || state === 'working' ? STUDIO_BUSY : NOTHING_TO_RETRY);
  if (live(slug)) return conflict(STUDIO_BUSY);
  void openRun(slug, { pace: paceOf(slug) });
  return ok(getProject(slug));
});
