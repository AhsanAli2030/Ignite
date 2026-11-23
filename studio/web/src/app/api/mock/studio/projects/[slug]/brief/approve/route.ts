import { BRIEF_READING, isBlocked, lint } from 'studio-shared';
import { bad, conflict, mockRoute, notFound, ok } from '../../../../_lib';
import { live } from '@/lib/mock/studio/runs';
import { approveBrief, latestBrief, lookAgainRunning, startSpec } from '@/lib/mock/studio/store';
import { approveSiteBrief, isSite } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

/** Freeze the working Brief and queue the plan (the SPEC job) from it. Refused (409) while Studio is still reading an answer, as the API refuses it. */
export const POST = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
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
