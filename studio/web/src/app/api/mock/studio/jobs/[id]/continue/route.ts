import { bad, notFound, ok } from '../../../_lib';
import { continueJob, findJob } from '@/lib/mock/studio/store';

type Ctx = { params: Promise<{ id: string }> };

/** A stopped or failed build carries on from the pages it had made. */
export async function POST(_: Request, { params }: Ctx) {
  const { id } = await params;
  if (!findJob(id)) return notFound('No such build');
  const r = continueJob(id);
  return typeof r === 'string' ? bad(r) : ok(r, 201);
}
