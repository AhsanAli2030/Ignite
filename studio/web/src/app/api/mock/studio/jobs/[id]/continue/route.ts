import { bad, mockRoute, notFound, ok } from '../../../_lib';
import { continueJob, findJob } from '@/lib/mock/studio/store';
import { continueSiteJob, siteJob } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ id: string }> };

/** A stopped or failed build carries on from the pages it had made. */
export const POST = mockRoute(async (_: Request, { params }: Ctx) => {
  const { id } = await params;
  if (siteJob(id)) {
    const r = continueSiteJob(id);
    return typeof r === 'string' ? bad(r) : ok(r, 201);
  }
  if (!findJob(id)) return notFound('No such build');
  const r = continueJob(id);
  return typeof r === 'string' ? bad(r) : ok(r, 201);
});
