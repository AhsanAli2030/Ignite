import { bad, notFound, ok } from '../../../../../_lib';
import { projectRow, undoChange } from '@/lib/mock/studio/store';
import { isSite, undoSiteChange } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string; id: string }> };

export async function POST(_: Request, { params }: Ctx) {
  const { slug, id } = await params;
  if (!isSite(slug) && !projectRow(slug)) return notFound('No such project');
  const r = isSite(slug) ? undoSiteChange(slug, id) : undoChange(slug, id);
  return typeof r === 'string' ? bad(r) : ok(r, 201);
}
