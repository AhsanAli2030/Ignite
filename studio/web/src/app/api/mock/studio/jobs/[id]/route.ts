import { mockRoute, notFound, ok } from '../../_lib';
import { findJob, jobView } from '@/lib/mock/studio/store';
import { siteJobView } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ id: string }> };

export const GET = mockRoute(async (_: Request, { params }: Ctx) => {
  const { id } = await params;
  const site = siteJobView(id);
  if (site) return ok(site);
  const j = findJob(id);
  return j ? ok(jobView(j)) : notFound('No such build');
});
