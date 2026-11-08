import { bad, mockRoute, notFound, ok } from '../../../../_lib';
import { approveSpec, projectRow } from '@/lib/mock/studio/store';
import { approvePlan, isSite } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

/** Approves the latest plan (it must have passed) and queues the Build. */
export const POST = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  if (!isSite(slug) && !projectRow(slug)) return notFound('No such project');
  const r = isSite(slug) ? approvePlan(slug) : approveSpec(slug);
  return typeof r === 'string' ? bad(r) : ok(r, 201);
});
