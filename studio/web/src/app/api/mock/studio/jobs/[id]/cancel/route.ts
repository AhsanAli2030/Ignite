import { notFound, ok } from '../../../_lib';
import { cancelJob } from '@/lib/mock/studio/store';

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_: Request, { params }: Ctx) {
  const j = cancelJob((await params).id);
  return j ? ok(j) : notFound('No such build');
}
