import { mockRoute, notFound, ok, sleep } from '../../../../_lib';
import { getProject, projectRow } from '@/lib/mock/studio/store';
import { isSite, wakeSite } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

export const POST = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  if (isSite(slug)) { await sleep(900); return ok(wakeSite(slug)); }
  const row = projectRow(slug);
  if (!row) return notFound('No such project');
  await sleep(1200);
  row.previewAwake = true;
  row.idle = false;
  return ok(getProject(slug));
});
