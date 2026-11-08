import { mockRoute, notFound, ok } from '../../../_lib';
import { cancelJob } from '@/lib/mock/studio/store';
import { cancelSiteJob } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ id: string }> };

export const POST = mockRoute(async (_: Request, { params }: Ctx) => {
  const { id } = await params;
  const j = cancelSiteJob(id) ?? cancelJob(id);
  return j ? ok(j) : notFound('No such build');
});
