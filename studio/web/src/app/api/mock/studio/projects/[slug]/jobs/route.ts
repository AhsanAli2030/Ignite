import { mockRoute, notFound, ok } from '../../../_lib';
import { getProject, jobsFor } from '@/lib/mock/studio/store';
import { isSite, siteJobsFor } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

export const GET = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  if (isSite(slug)) return ok(siteJobsFor(slug));
  return getProject(slug) ? ok(jobsFor(slug)) : notFound('No such project');
});
