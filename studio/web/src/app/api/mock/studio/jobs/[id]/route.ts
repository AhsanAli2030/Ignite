import { notFound, ok } from '../../_lib';
import { findJob, jobView } from '@/lib/mock/studio/store';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  const j = findJob((await params).id);
  return j ? ok(jobView(j)) : notFound('No such build');
}
