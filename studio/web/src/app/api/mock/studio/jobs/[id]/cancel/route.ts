import { notFound, ok } from '../../../_lib';
import { cancelJob } from '@/lib/mock/studio/store';
import { cancelSiteJob } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_: Request, { params }: Ctx) {
  const { id } = await params;
  const j = cancelSiteJob(id) ?? cancelJob(id);
  return j ? ok(j) : notFound('No such build');
}
