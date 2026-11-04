import { bad, notFound, ok } from '../../../../../_lib';
import { isSite, undoSiteChange } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string; id: string }> };

export async function POST(_: Request, { params }: Ctx) {
  const { slug, id } = await params;
  if (!isSite(slug)) return notFound('Changes to apps aren’t part of this prototype');
  const r = undoSiteChange(slug, id);
  return typeof r === 'string' ? bad(r) : ok(r, 201);
}
