import { notFound, ok } from '../../../_lib';
import { findJob, startJob } from '@/lib/mock/studio/store';
import { bad } from '../../../_lib';
import { retrySiteJob, siteJob } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ id: string }> };

/** A new build from the same project's latest Brief. */
export async function POST(_: Request, { params }: Ctx) {
  const { id } = await params;
  if (siteJob(id)) {
    const r = retrySiteJob(id);
    return typeof r === 'string' ? bad(r) : ok(r, 201);
  }
  const j = findJob(id);
  return j ? ok(startJob(j.slug), 201) : notFound('No such build');
}
