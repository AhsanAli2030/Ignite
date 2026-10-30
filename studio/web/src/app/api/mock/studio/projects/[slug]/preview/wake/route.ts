import { notFound, ok, sleep } from '../../../../_lib';
import { getProject, projectRow } from '@/lib/mock/studio/store';

type Ctx = { params: Promise<{ slug: string }> };

export async function POST(_: Request, { params }: Ctx) {
  const { slug } = await params;
  const row = projectRow(slug);
  if (!row) return notFound('No such project');
  await sleep(1200);
  row.previewAwake = true;
  return ok(getProject(slug));
}
