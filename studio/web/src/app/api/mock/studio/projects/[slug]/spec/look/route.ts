import { bad, notFound, ok } from '../../../../_lib';
import { editPlan, isSite } from '@/lib/mock/studio/site/store';
import { LOOK_REQUEST } from 'studio-shared';

type Ctx = { params: Promise<{ slug: string }> };

/** "Try another look": a Plan job that designs a new look; the pages and their words stay. */
export async function POST(_: Request, { params }: Ctx) {
  const { slug } = await params;
  if (!isSite(slug)) return notFound('The app Spec stage isn’t part of this prototype');
  const r = editPlan(slug, LOOK_REQUEST, true);
  return typeof r === 'string' ? bad(r) : ok(r, 201);
}
