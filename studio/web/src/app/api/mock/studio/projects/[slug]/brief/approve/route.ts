import { isBlocked, lint } from 'studio-shared';
import { bad, mockRoute, notFound, ok } from '../../../../_lib';
import { approveBrief, latestBrief, startSpec } from '@/lib/mock/studio/store';
import { approveSiteBrief, isSite } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

/** Freeze the working Brief and queue the plan (the SPEC job) from it. */
export const POST = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  if (isSite(slug)) {
    const r = approveSiteBrief(slug);
    return typeof r === 'string' ? bad(r) : ok(r, 201);
  }
  const cur = latestBrief(slug);
  if (!cur) return notFound('No such project');
  if (isBlocked(lint(cur.data))) return bad('Resolve the blocking items in the brief first');
  approveBrief(slug);
  return ok({ brief: latestBrief(slug), job: startSpec(slug) }, 201);
});
