import { notFound, ok } from '../../../_lib';
import { findJob, startJob } from '@/lib/mock/studio/store';

type Ctx = { params: Promise<{ id: string }> };

/** A new build from the same project's latest Brief. */
export async function POST(_: Request, { params }: Ctx) {
  const j = findJob((await params).id);
  return j ? ok(startJob(j.slug), 201) : notFound('No such build');
}
