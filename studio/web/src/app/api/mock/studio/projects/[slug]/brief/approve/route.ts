import { BRIEF_ASKING, BRIEF_READING, isBlocked, lint } from 'studio-shared';
import { bad, conflict, mockRoute, notFound, ok } from '../../../../_lib';
import { live } from '@/lib/mock/studio/runs';
import { approveBrief, interviewOf, latestBrief, lookAgainRunning, startSpec } from '@/lib/mock/studio/store';
import { approveSiteBrief, isSite, latest as latestSite } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

/**
 * Freeze the working Brief and queue the plan (the SPEC job) from it. Refused (409) while Studio is still reading an answer, as the API refuses it, and while a round
 * waits for its answers (an app's, or a website's from the interview; BRIEF_ASKING: they would change the brief, so the person answers them, or lets Studio decide,
 * first), asked first, as the API asks it.
 */
export const POST = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  const planned = isSite(slug) ? !!latestSite(slug) && !latestSite(slug)!.data.source : !!latestBrief(slug);
  if (planned && interviewOf(slug).state === 'asking') return conflict(BRIEF_ASKING);
  if (live(slug)) return conflict(BRIEF_READING);
  if (isSite(slug)) {
    const r = approveSiteBrief(slug);
    return typeof r === 'string' ? bad(r) : ok(r, 201);
  }
  const cur = latestBrief(slug);
  if (!cur) return notFound('No such project');
  if (lookAgainRunning(slug)) return bad('Another look is being made: approve when it is ready');   // the API's `assertLookSettled`
  if (isBlocked(lint(cur.data))) return bad('Resolve the blocking items in the brief first');
  approveBrief(slug);
  return ok({ brief: latestBrief(slug), job: startSpec(slug) }, 201);
});
