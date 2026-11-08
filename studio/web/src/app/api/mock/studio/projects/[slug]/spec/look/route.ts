import { bad, mockRoute, notFound, ok } from '../../../../_lib';
import { editSpec, projectRow } from '@/lib/mock/studio/store';
import { editPlan, isSite } from '@/lib/mock/studio/site/store';
import { LOOK_REQUEST } from 'studio-shared';

type Ctx = { params: Promise<{ slug: string }> };

/** "Try another look": a Plan job that designs a new look; the data and the pages stay. */
export const POST = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  if (!isSite(slug) && !projectRow(slug)) return notFound('No such project');
  const r = isSite(slug) ? editPlan(slug, LOOK_REQUEST, true) : editSpec(slug, LOOK_REQUEST, true);
  return typeof r === 'string' ? bad(r) : ok(r, 201);
});
