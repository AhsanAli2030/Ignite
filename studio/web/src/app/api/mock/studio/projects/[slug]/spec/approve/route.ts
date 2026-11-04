import { bad, notFound, ok } from '../../../../_lib';
import { approvePlan, isSite } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

/** Approves the latest Plan (it must have passed) and queues the Build. Apps: not in this prototype. */
export async function POST(_: Request, { params }: Ctx) {
  const { slug } = await params;
  if (!isSite(slug)) return notFound('The app Spec stage isn’t part of this prototype');
  const r = approvePlan(slug);
  return typeof r === 'string' ? bad(r) : ok(r, 201);
}
