import { bad, mockRoute, notFound, ok } from '../../../_lib';
import { findJob, retryJob } from '@/lib/mock/studio/store';
import { retrySiteJob, siteJob } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ id: string }> };

/** A new job like this one, from the same project's latest Brief and plan. */
export const POST = mockRoute(async (_: Request, { params }: Ctx) => {
  const { id } = await params;
  if (siteJob(id)) {
    const r = retrySiteJob(id);
    return typeof r === 'string' ? bad(r) : ok(r, 201);
  }
  if (!findJob(id)) return notFound('No such build');
  const r = retryJob(id);
  return typeof r === 'string' ? bad(r) : ok(r, 201);
});
